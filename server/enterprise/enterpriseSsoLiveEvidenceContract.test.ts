import { createSign, generateKeyPairSync } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  analyzeEnterpriseSsoLiveEvidencePayload,
  analyzeEnterpriseSsoLiveEvidenceStaticContract,
  buildEnterpriseSsoLiveEvidenceTemplate,
  verifyEnterpriseSsoLiveEvidence
} from "../../scripts/verify/enterprise-sso-live-evidence-contract.mjs";

const keyPair = generateKeyPairSync("rsa", { modulusLength: 2048 });
const publicJwk = {
  ...keyPair.publicKey.export({ format: "jwk" }),
  alg: "RS256",
  kid: "live-evidence-unit-key",
  use: "sig"
};

function base64UrlJson(value: unknown): string {
  return Buffer.from(JSON.stringify(value), "utf8").toString("base64url");
}

function signJwt(payloadOverrides: Record<string, unknown> = {}): string {
  const now = Math.floor(Date.now() / 1000);
  const header = base64UrlJson({
    alg: "RS256",
    kid: "live-evidence-unit-key",
    typ: "JWT"
  });
  const payload = base64UrlJson({
    aud: "digentra-classroom-api",
    digentra_tenant_id: "tenant_unit",
    exp: now + 300,
    iat: now,
    iss: "https://idp.school.example",
    sub: "idp-live-evidence-subject",
    ...payloadOverrides
  });
  const signingInput = `${header}.${payload}`;
  const signature = createSign("RSA-SHA256")
    .update(signingInput)
    .sign(keyPair.privateKey)
    .toString("base64url");

  return `${signingInput}.${signature}`;
}

function liveEvidenceEnv(token: string): NodeJS.ProcessEnv {
  return {
    ENTERPRISE_RUNTIME_TENANT_ID: "tenant_unit",
    ENTERPRISE_SSO_JWKS_JSON: JSON.stringify({ keys: [publicJwk] }),
    ENTERPRISE_SSO_JWT_ALLOWED_ALGORITHMS: "RS256",
    ENTERPRISE_SSO_JWT_AUDIENCE: "digentra-classroom-api",
    ENTERPRISE_SSO_JWT_ISSUER: "https://idp.school.example",
    ENTERPRISE_SSO_JWT_TENANT_CLAIM: "digentra_tenant_id",
    ENTERPRISE_SSO_LIVE_EVIDENCE_JWT: token,
    ENTERPRISE_SSO_LIVE_EVIDENCE_MAX_TOKEN_SECONDS: "3600",
    ENTERPRISE_SSO_LIVE_EVIDENCE_TENANT_ID: "tenant_unit",
    NODE_ENV: "test",
    REQUIRE_ENTERPRISE_SSO_JWT_TENANT_CLAIM: "true"
  };
}

describe("enterprise SSO live evidence contract", () => {
  it("verifies a short-lived live IdP JWT against JWKS and returns sanitized evidence", async () => {
    const token = signJwt();
    const evidence = await verifyEnterpriseSsoLiveEvidence(liveEvidenceEnv(token));

    expect(evidence).toMatchObject({
      audiences: ["digentra-classroom-api"],
      issuer: "https://idp.school.example",
      keyAuthority: "jwks-json",
      tenantId: "tenant_unit"
    });
    expect(evidence.subjectSha256).toMatch(/^sha256:[a-f0-9]{64}$/u);
    expect(evidence.subjectSha256).not.toContain("idp-live-evidence-subject");
    expect(JSON.stringify(evidence)).not.toContain(token);
  });

  it("rejects missing or placeholder live evidence tokens", async () => {
    await expect(
      verifyEnterpriseSsoLiveEvidence(liveEvidenceEnv("<set-short-lived-live-idp-jwt-in-secret-manager>"))
    ).rejects.toThrow("ENTERPRISE_SSO_LIVE_EVIDENCE_JWT must contain a short-lived live IdP JWT.");
  });

  it("rejects evidence tokens whose lifetime exceeds the allowed evidence window", async () => {
    const now = Math.floor(Date.now() / 1000);
    const token = signJwt({
      exp: now + 7200,
      iat: now
    });

    await expect(verifyEnterpriseSsoLiveEvidence(liveEvidenceEnv(token))).rejects.toThrow(
      "Live SSO evidence token lifetime exceeds the allowed evidence window."
    );
  });

  it("fails closed when the live-evidence token window is not a bounded integer", async () => {
    const token = signJwt();

    for (const invalidWindow of ["", "not-a-number", "3600.5", "59", "86401"]) {
      await expect(
        verifyEnterpriseSsoLiveEvidence({
          ...liveEvidenceEnv(token),
          ENTERPRISE_SSO_LIVE_EVIDENCE_MAX_TOKEN_SECONDS: invalidWindow
        })
      ).rejects.toThrow(
        "ENTERPRISE_SSO_LIVE_EVIDENCE_MAX_TOKEN_SECONDS must be an integer between 60 and 86400."
      );
    }
  });

  it("builds a secret-free operator template that cannot satisfy live evidence", () => {
    const template = buildEnterpriseSsoLiveEvidenceTemplate({
      generatedAt: "2026-07-01T12:00:00.000Z"
    });
    const analysis = analyzeEnterpriseSsoLiveEvidencePayload(template);
    const serialized = JSON.stringify(template);

    expect(template).toMatchObject({
      schema: "digentra-enterprise-sso-live-evidence-template-v1",
      templateOnly: true,
      validationCommand: "npm run verify:enterprise-sso-live-evidence:env"
    });
    expect(serialized).not.toContain("eyJ");
    expect(serialized).not.toContain("-----BEGIN");
    expect(serialized).not.toContain("postgres://");
    expect(analysis.ok).toBe(false);
    expect(analysis.results).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          details: expect.objectContaining({
            issue: "sso-live-evidence-template-cannot-satisfy-release-gate"
          }),
          name: "evidence-not-template",
          status: "failed"
        })
      ])
    );
    expect(
      analysis.results.find((result) => result.name === "evidence-secret-hygiene")
    ).toMatchObject({
      status: "passed"
    });
  });

  it("keeps the static production SSO live evidence contract wired", async () => {
    const analysis = await analyzeEnterpriseSsoLiveEvidenceStaticContract();

    expect(analysis.ok).toBe(true);
    expect(analysis.results).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          name: "package-script-sso:live-evidence:template",
          status: "passed"
        }),
        expect.objectContaining({
          name: "package-script-verify:enterprise-sso-live-evidence",
          status: "passed"
        }),
        expect.objectContaining({
          name: "source-contract-docs/enterprise-security-baseline.md",
          status: "passed"
        })
      ])
    );
  });
});
