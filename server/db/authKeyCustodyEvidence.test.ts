import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  AUTH_KEY_CUSTODY_EVIDENCE_SCHEMA,
  buildAuthKeyCustodyEvidenceTemplate,
  buildAuthKeyCustodyEvidenceGate,
  DEFAULT_AUTH_KEY_CUSTODY_EVIDENCE_PATH,
  resolveAuthKeyCustodyEvidencePath
} from "../../scripts/lib/authKeyCustodyEvidence.mjs";

const rootDir = process.cwd();
const requiredSecretNames = [
  "CLERK_SECRET_KEY",
  "CLERK_WEBHOOK_SECRET",
  "ENTERPRISE_SESSION_TOKEN_SECRET",
  "ENTERPRISE_METRICS_ACCESS_TOKEN",
  "ENTERPRISE_AI_OUTBOX_WEBHOOK_SECRET",
  "DATABASE_BACKUP_ENCRYPTION_KEY",
  "OPENAI_API_KEY",
  "GEMINI_API_KEY",
  "FAL_KEY"
];

function secretRefs(overrides: Record<string, unknown> = {}) {
  const workerSecretNames = new Set([
    "CLERK_WEBHOOK_SECRET",
    "ENTERPRISE_METRICS_ACCESS_TOKEN"
  ]);

  return requiredSecretNames.map((name, index) => ({
    custodyRefSha256: `sha256:${String(index + 1).repeat(64).slice(0, 64)}`,
    lastRotatedAt: "2026-06-20T10:00:00.000Z",
    name,
    nextRotationDueAt: "2026-08-20T10:00:00.000Z",
    rotationEnabled: true,
    scope: workerSecretNames.has(name) ? "worker-secret" : "server-only",
    ...overrides
  }));
}

function authKeyCustodyFixture(overrides: Record<string, unknown> = {}) {
  return {
    approvals: [
      {
        approvedAt: "2026-06-29T10:55:00.000Z",
        reviewerSha256: `sha256:${"a".repeat(64)}`,
        role: "identity-owner",
        ticket: "CHG-2026-0629-AUTHKEY"
      },
      {
        approvedAt: "2026-06-29T10:56:00.000Z",
        reviewerSha256: `sha256:${"b".repeat(64)}`,
        role: "security-owner",
        ticket: "CHG-2026-0629-AUTHKEY"
      }
    ],
    capturedAt: "2026-06-29T10:50:00.000Z",
    clerk: {
      applicationIdSha256: `sha256:${"c".repeat(64)}`,
      instanceIdSha256: `sha256:${"d".repeat(64)}`,
      issuer: "https://clerk.classroom.digentra.co",
      jwksUrl: "https://clerk.classroom.digentra.co/.well-known/jwks.json",
      jwtAudience: "digentra-classroom-api",
      jwtTemplateName: "digentra-classroom-api",
      productionInstanceConfigured: true,
      publishableKeyPrefix: "pk_live",
      webhookSigningEnabled: true
    },
    custodians: [
      {
        identitySha256: `sha256:${"e".repeat(64)}`,
        mfaRequired: true,
        reviewedAt: "2026-06-20T10:00:00.000Z",
        role: "identity-owner"
      },
      {
        identitySha256: `sha256:${"f".repeat(64)}`,
        mfaRequired: true,
        reviewedAt: "2026-06-20T10:00:00.000Z",
        role: "platform-owner"
      },
      {
        identitySha256: `sha256:${"1".repeat(64)}`,
        mfaRequired: true,
        reviewedAt: "2026-06-20T10:00:00.000Z",
        role: "security-owner"
      }
    ],
    environment: "production",
    expiresAt: "2026-06-29T11:50:00.000Z",
    schema: AUTH_KEY_CUSTODY_EVIDENCE_SCHEMA,
    secretCustody: {
      emergencyRotationRunbookSha256: `sha256:${"2".repeat(64)}`,
      lastRotationDrillAt: "2026-06-10T10:00:00.000Z",
      provider: "cloudflare_secrets_store",
      region: "global",
      rotationCadenceDays: 90
    },
    secretRefs: secretRefs(),
    sessionAuthority: {
      exactIssuedTokenHashStored: true,
      nativeSecureStoreProof: true,
      postgresSessionAuthority: true,
      sessionAudience: "digentra-classroom-api",
      sessionTokenSecretMinBytes: 64,
      webCookieHostOnly: true
    },
    source: {
      capturedBy: "github-actions",
      changeTicket: "CHG-2026-0629-AUTHKEY",
      evidenceArtifacts: [
        {
          label: "clerk-doctor-production",
          path: "work/auth-key-custody/clerk-doctor.json",
          sha256: `sha256:${"3".repeat(64)}`
        },
        {
          label: "cloudflare-secret-inventory",
          path: "work/auth-key-custody/cloudflare-secret-inventory.json",
          sha256: `sha256:${"4".repeat(64)}`
        }
      ],
      kind: "cloudflare-secret-inventory"
    },
    workerSecretPolicy: {
      allowedWorkerSecrets: ["CLERK_WEBHOOK_SECRET", "ENTERPRISE_METRICS_ACCESS_TOKEN"],
      clerkServerSecretsForbidden: true,
      providerApiSecretsForbidden: true,
      rawDatabaseSecretsForbidden: true,
      sessionTokenSecretForbidden: true
    },
    ...overrides
  };
}

describe("auth key custody evidence path guard", () => {
  it("keeps auth key custody evidence under work by default", () => {
    expect(resolveAuthKeyCustodyEvidencePath(undefined, { rootDir })).toEqual({
      path: path.join(rootDir, DEFAULT_AUTH_KEY_CUSTODY_EVIDENCE_PATH),
      relativePath: DEFAULT_AUTH_KEY_CUSTODY_EVIDENCE_PATH
    });
  });

  it("rejects remote or non-work evidence paths", () => {
    expect(
      resolveAuthKeyCustodyEvidencePath("https://example.com/auth-key-custody.json", {
        rootDir
      })
    ).toEqual({
      error: "Auth key custody evidence path must be a local JSON artifact."
    });
    expect(
      resolveAuthKeyCustodyEvidencePath("/Users/operator/auth-key-custody.json", {
        rootDir
      })
    ).toMatchObject({
      error: "Auth key custody evidence path must stay under work/."
    });
  });
});

describe("auth key custody evidence guard", () => {
  it("builds a secret-free operator template that cannot satisfy the release gate", () => {
    const template = buildAuthKeyCustodyEvidenceTemplate({
      generatedAt: "2026-06-29T10:50:00.000Z"
    });
    const gate = buildAuthKeyCustodyEvidenceGate(template, {
      now: "2026-06-29T11:00:00.000Z"
    });

    expect(template).toMatchObject({
      schema: AUTH_KEY_CUSTODY_EVIDENCE_SCHEMA,
      templateOnly: true
    });
    expect(gate).toMatchObject({
      status: "invalid"
    });
    expect(gate.issues).toContain("auth-key-custody-template-cannot-satisfy-release-gate");
    expect(gate.issues.some((issue) => issue.startsWith("secret-like-"))).toBe(false);
  });

  it("accepts fresh Clerk JWT, session-secret, Worker secret, and rotation custody evidence", () => {
    expect(
      buildAuthKeyCustodyEvidenceGate(authKeyCustodyFixture(), {
        now: "2026-06-29T11:00:00.000Z"
      })
    ).toMatchObject({
      clerkJwtTemplateName: "digentra-classroom-api",
      custodyProvider: "cloudflare_secrets_store",
      environment: "production",
      issues: [],
      status: "valid"
    });
  });

  it("rejects raw secrets, bearer JWTs, and credential-bearing database URLs in evidence", () => {
    expect(
      buildAuthKeyCustodyEvidenceGate(
        authKeyCustodyFixture({
          raw: "sk_live_this_should_not_be_in_evidence",
          source: {
            capturedBy: "github-actions",
            changeTicket: "CHG-2026-0629-AUTHKEY",
            evidenceArtifacts: [
              {
                label: "bad",
                path: "work/auth-key-custody/bad.json",
                sha256: `sha256:${"5".repeat(64)}`
              }
            ],
            kind: "cloudflare-secret-inventory",
            note: "Bearer eyJhbGciOiJSUzI1NiJ9.eyJzdWIiOiJ1c2VyIn0.thisIsNotAllowedHere",
            publicDatabase: "postgres://digentra_app:secret@db.example/digentra"
          }
        }),
        {
          now: "2026-06-29T11:00:00.000Z"
        }
      ).issues
    ).toEqual(
      expect.arrayContaining([
        "secret-like-key:raw",
        "secret-like-value:raw",
        "secret-like-value:source.note",
        "secret-like-value:source.publicDatabase"
      ])
    );
  });

  it("rejects non-production Clerk or mismatched JWT template configuration", () => {
    expect(
      buildAuthKeyCustodyEvidenceGate(
        authKeyCustodyFixture({
          clerk: {
            applicationIdSha256: `sha256:${"c".repeat(64)}`,
            instanceIdSha256: `sha256:${"d".repeat(64)}`,
            issuer: "https://clerk.classroom.digentra.co",
            jwksUrl: "https://another.example/.well-known/jwks.json",
            jwtAudience: "wrong-audience",
            jwtTemplateName: "default",
            productionInstanceConfigured: false,
            publishableKeyPrefix: "pk_test",
            webhookSigningEnabled: false
          }
        }),
        {
          now: "2026-06-29T11:00:00.000Z"
        }
      ).issues
    ).toEqual(
      expect.arrayContaining([
        "clerk-jwks-host-mismatch",
        "clerk-production-instance-not-configured",
        "clerk-publishable-key-not-live",
        "clerk-webhook-signing-not-enabled",
        "invalid-clerk-jwt-audience",
        "invalid-clerk-jwt-template"
      ])
    );
  });

  it("rejects provider/session/database secrets as Worker secret refs", () => {
    expect(
      buildAuthKeyCustodyEvidenceGate(
        authKeyCustodyFixture({
          secretRefs: secretRefs({ scope: "worker-secret" }),
          workerSecretPolicy: {
            allowedWorkerSecrets: [
              "CLERK_WEBHOOK_SECRET",
              "ENTERPRISE_METRICS_ACCESS_TOKEN",
              "ENTERPRISE_SESSION_TOKEN_SECRET"
            ],
            clerkServerSecretsForbidden: false,
            providerApiSecretsForbidden: true,
            rawDatabaseSecretsForbidden: true,
            sessionTokenSecretForbidden: false
          }
        }),
        {
          now: "2026-06-29T11:00:00.000Z"
        }
      ).issues
    ).toEqual(
      expect.arrayContaining([
        "forbidden-worker-secret-ref:CLERK_SECRET_KEY",
        "forbidden-worker-secret-ref:ENTERPRISE_SESSION_TOKEN_SECRET",
        "forbidden-worker-secret-ref:OPENAI_API_KEY",
        "unexpected-allowed-worker-secret:ENTERPRISE_SESSION_TOKEN_SECRET",
        "worker-secret-policy-not-enforced:clerkServerSecretsForbidden",
        "worker-secret-policy-not-enforced:sessionTokenSecretForbidden"
      ])
    );
  });

  it("rejects stale evidence, weak session authority, and missing custodians", () => {
    expect(
      buildAuthKeyCustodyEvidenceGate(
        authKeyCustodyFixture({
          capturedAt: "2026-06-29T09:00:00.000Z",
          custodians: [],
          expiresAt: "2026-06-29T10:30:00.000Z",
          secretCustody: {
            emergencyRotationRunbookSha256: "not-a-sha",
            lastRotationDrillAt: "2025-01-01T10:00:00.000Z",
            provider: "spreadsheet",
            region: "",
            rotationCadenceDays: 365
          },
          sessionAuthority: {
            exactIssuedTokenHashStored: false,
            nativeSecureStoreProof: false,
            postgresSessionAuthority: false,
            sessionAudience: "wrong",
            sessionTokenSecretMinBytes: 16,
            webCookieHostOnly: false
          }
        }),
        {
          maxAgeMinutes: 30,
          now: "2026-06-29T11:00:00.000Z"
        }
      ).issues
    ).toEqual(
      expect.arrayContaining([
        "auth-key-custody-evidence-expired",
        "auth-key-custody-evidence-stale",
        "exact-issued-session-token-hash-not-stored",
        "invalid-secret-custody-provider",
        "invalid-secret-emergency-rotation-runbook-sha256",
        "invalid-secret-rotation-cadence-days",
        "invalid-session-authority-audience",
        "missing-custodian-role:identity-owner",
        "missing-secret-custody-region",
        "native-session-proof-not-secure-store",
        "postgres-session-authority-not-required",
        "secret-rotation-drill-stale",
        "session-token-secret-too-short",
        "web-session-cookie-not-host-only"
      ])
    );
  });
});
