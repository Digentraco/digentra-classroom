import { describe, expect, it } from "vitest";
import {
  analyzeEnterpriseSessionAuthorityLiveEvidence,
  analyzeEnterpriseSessionAuthorityLiveEvidenceStaticContract,
  buildEnterpriseSessionAuthorityLiveEvidenceTemplate,
  sessionAuthorityEvidenceSchema
} from "../../scripts/verify/enterprise-session-authority-live-evidence-contract.mjs";

const now = "2026-06-21T03:00:00.000Z";

function queryDigest(label: string): string {
  return `sha256:${Buffer.from(label).toString("hex").padEnd(64, "0").slice(0, 64)}`;
}

function validEvidence(overrides: Record<string, unknown> = {}) {
  return {
    apiBaseUrl: "https://api.digentra.example",
    assertions: [
      "enterprise_sessions-token-hash-present",
      "enterprise_sessions-external-key-authority",
      "runtime-auth-token-hash-match",
      "same-tenant-user-join",
      "deleted-user-session-fail-closed",
      "rls-forced"
    ].map((name) => ({
      name,
      querySha256: queryDigest(name),
      status: "passed"
    })),
    capturedAt: "2026-06-21T02:30:00.000Z",
    environment: "cloudflare-production",
    metrics: {
      activeSessions: 8,
      activeSessionsMissingTokenHash: 0,
      crossTenantAuthorityDrift: 0,
      deletedUserAuthorityDrift: 0,
      metadataSessionIdFallbackRows: 0,
      revokedSessions: 2,
      sessionsMissingExternalKey: 0,
      sessionsMissingTokenHash: 0,
      totalSessions: 10
    },
    reviewedBy: "Security Owner",
    reviewTicket: "SEC-SESSION-AUTH-2026-06-21",
    schema: sessionAuthorityEvidenceSchema,
    sessionAuthority: {
      databaseBackend: "postgres",
      postgresReadModelAuthority: true,
      rlsForced: true,
      runtimeAuthorizationUsesTokenHash: true,
      sourceTable: "enterprise_sessions",
      tokenHashAuthority: true
    },
    tenantId: "tenant_northview",
    ...overrides
  };
}

describe("enterprise session authority live evidence contract", () => {
  it("accepts sanitized PostgreSQL session authority evidence", () => {
    const analysis = analyzeEnterpriseSessionAuthorityLiveEvidence(validEvidence(), { now });

    expect(analysis.ok).toBe(true);
    expect(analysis.summary).toMatchObject({
      failed: 0,
      total: 12
    });
    expect(analysis.evidenceDigest).toMatch(/^sha256:[a-f0-9]{64}$/u);
  });

  it("builds a secret-free operator template that cannot satisfy live evidence", () => {
    const template = buildEnterpriseSessionAuthorityLiveEvidenceTemplate({
      capturedAt: "2026-06-21T02:30:00.000Z"
    });
    const analysis = analyzeEnterpriseSessionAuthorityLiveEvidence(template, { now });

    expect(template).toMatchObject({
      schema: sessionAuthorityEvidenceSchema,
      templateOnly: true
    });
    expect(analysis.ok).toBe(false);
    expect(analysis.results).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          details: expect.objectContaining({
            issue: "session-authority-template-cannot-satisfy-release-gate"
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

  it("rejects token drift, missing required assertions, and raw session authority material", () => {
    const analysis = analyzeEnterpriseSessionAuthorityLiveEvidence(
      validEvidence({
        assertions: [
          {
            name: "enterprise_sessions-token-hash-present",
            querySha256: queryDigest("enterprise_sessions-token-hash-present"),
            status: "passed"
          }
        ],
        metrics: {
          activeSessions: 8,
          activeSessionsMissingTokenHash: 1,
          crossTenantAuthorityDrift: 0,
          deletedUserAuthorityDrift: 0,
          metadataSessionIdFallbackRows: 0,
          revokedSessions: 2,
          sessionsMissingExternalKey: 0,
          sessionsMissingTokenHash: 1,
          totalSessions: 10
        },
        rawSessionId: "session_leaked_live_authority",
        userEmail: "teacher@northview.example"
      }),
      { now }
    );

    expect(analysis.ok).toBe(false);
    expect(analysis.results).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          name: "session-authority-zero-drift",
          status: "failed"
        }),
        expect.objectContaining({
          name: "session-authority-assertion-coverage",
          status: "failed"
        }),
        expect.objectContaining({
          name: "evidence-secret-hygiene",
          status: "failed"
        })
      ])
    );
  });

  it("keeps the production session authority live evidence contract wired", async () => {
    const analysis = await analyzeEnterpriseSessionAuthorityLiveEvidenceStaticContract();

    expect(analysis.ok).toBe(true);
    expect(analysis.results).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          name: "package-script-verify:enterprise-session-authority-live-evidence",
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
