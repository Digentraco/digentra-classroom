import { describe, expect, it } from "vitest";
import fs from "fs/promises";
import { analyzeEnterpriseSessionAuthorityLiveEvidence } from "../../scripts/verify/enterprise-session-authority-live-evidence-contract.mjs";
import {
  buildSessionAuthorityLiveEvidence,
  type SessionAuthorityEvidenceQueryClient
} from "../../scripts/db/buildSessionAuthorityLiveEvidence";

const now = "2026-06-21T12:00:00.000Z";

function createAggregateClient(overrides: Record<string, unknown> = {}) {
  const queries: string[] = [];
  const row = {
    activeSessions: 7,
    activeSessionsMissingTokenHash: 0,
    crossTenantAuthorityDrift: 0,
    deletedUserAuthorityDrift: 0,
    metadataSessionIdFallbackRows: 0,
    revokedSessions: 2,
    sessionsMissingExternalKey: 0,
    sessionsMissingTokenHash: 0,
    totalSessions: 9,
    ...overrides
  };
  const client: SessionAuthorityEvidenceQueryClient = {
    async query<T = Record<string, unknown>>(text: string, values?: unknown[]) {
      queries.push(`${text} ${JSON.stringify(values ?? [])}`);

      if (text.includes("FROM enterprise_tenants")) {
        return {
          rows: [
            {
              id: "00000000-0000-0000-0000-000000000001"
            }
          ] as T[]
        };
      }

      if (text.includes("pg_class")) {
        return {
          rows: [
            {
              rlsForced: true
            }
          ] as T[]
        };
      }

      if (text.includes("enterprise_sessions")) {
        return {
          rows: [row] as T[]
        };
      }

      throw new Error(`Unexpected query: ${text}`);
    }
  };

  return { client, queries };
}

describe("enterprise session authority evidence builder", () => {
  it("builds sanitized PostgreSQL session authority evidence from aggregate live queries", async () => {
    const { client, queries } = createAggregateClient();

    const evidence = await buildSessionAuthorityLiveEvidence(client, {
      apiBaseUrl: "https://api.digentra.example",
      capturedAt: now,
      environment: "cloudflare-production",
      reviewedBy: "Security Owner",
      reviewTicket: "SEC-SESSION-AUTH-2026-06-21",
      tenantExternalKey: "tenant_northview"
    });

    expect(evidence).toMatchObject({
      apiBaseUrl: "https://api.digentra.example",
      environment: "cloudflare-production",
      tenantId: "tenant_northview"
    });
    expect(evidence.metrics).toMatchObject({
      activeSessions: 7,
      activeSessionsMissingTokenHash: 0,
      metadataSessionIdFallbackRows: 0,
      totalSessions: 9
    });
    expect(JSON.stringify(evidence)).not.toMatch(
      /session_leaked|raw-session-token|teacher@|postgres:\/\//u
    );
    expect(queries.join("\n")).not.toMatch(/SELECT\s+token_hash\b/iu);

    const analysis = analyzeEnterpriseSessionAuthorityLiveEvidence(evidence, { now });

    expect(analysis.ok).toBe(true);
  });

  it("fails closed instead of writing passing evidence when live session authority drift exists", async () => {
    const { client } = createAggregateClient({
      activeSessionsMissingTokenHash: 1,
      sessionsMissingTokenHash: 1
    });

    await expect(
      buildSessionAuthorityLiveEvidence(client, {
        apiBaseUrl: "https://api.digentra.example",
        capturedAt: now,
        environment: "cloudflare-production",
        reviewedBy: "Security Owner",
        reviewTicket: "SEC-SESSION-AUTH-2026-06-21",
        tenantExternalKey: "tenant_northview"
      })
    ).rejects.toThrow(/session authority drift/i);
  });

  it("keeps the protected CI live-evidence builder wired before release claims", async () => {
    const [packageJsonText, workflow] = await Promise.all([
      fs.readFile("package.json", "utf8"),
      fs.readFile(".github/workflows/enterprise-readiness.yml", "utf8")
    ]);
    const packageJson = JSON.parse(packageJsonText);

    expect(packageJson.scripts["db:session-authority-live-evidence:template"]).toBe(
      "node scripts/db/write-session-authority-live-evidence-template.mjs"
    );
    expect(packageJson.scripts["db:session-authority-live-evidence"]).toBe(
      "tsx scripts/db/buildSessionAuthorityLiveEvidence.ts"
    );
    [
      "Build PostgreSQL session authority live evidence",
      "npm run db:session-authority-live-evidence",
      "Verify PostgreSQL session authority live evidence",
      "npm run verify:enterprise-session-authority-live-evidence:env",
      "PRODUCTION_DATABASE_URL",
      "ENTERPRISE_SESSION_AUTH_LIVE_EVIDENCE_API_BASE_URL",
      "ENTERPRISE_SESSION_AUTH_LIVE_EVIDENCE_PATH",
      "REQUIRE_ENTERPRISE_SESSION_AUTH_LIVE_EVIDENCE: \"true\""
    ].forEach((token) => {
      expect(workflow).toContain(token);
    });
  });
});
