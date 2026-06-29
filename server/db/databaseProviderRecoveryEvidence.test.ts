import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  buildDatabaseProviderRecoveryEvidenceGate,
  DEFAULT_DATABASE_PROVIDER_RECOVERY_EVIDENCE_PATH,
  resolveDatabaseProviderRecoveryEvidencePath
} from "../../scripts/lib/databaseProviderRecoveryEvidence.mjs";

const rootDir = process.cwd();

function providerRecoveryFixture(overrides: Record<string, unknown> = {}) {
  return {
    capturedAt: "2026-06-29T10:58:00.000Z",
    database: {
      clusterIdSha256: `sha256:${"c".repeat(64)}`,
      engine: "pg",
      productDatabaseName: "digentra_classroom",
      region: "nyc3"
    },
    expiresAt: "2026-06-29T11:30:00.000Z",
    pitr: {
      enabled: true,
      latestRestorableTime: "2026-06-29T10:55:00.000Z",
      retentionDays: 7,
      rpoMinutes: 15,
      rtoMinutes: 30
    },
    provider: "digitalocean_managed_postgres",
    schema: "digentra-database-provider-recovery-evidence-v1",
    source: {
      capturedBy: "github-actions",
      evidenceArtifacts: [
        {
          label: "digitalocean-database-cluster",
          path: "work/provider-recovery/digitalocean-cluster.json",
          sha256: `sha256:${"a".repeat(64)}`
        },
        {
          label: "digitalocean-database-backups",
          path: "work/provider-recovery/digitalocean-backups.json",
          sha256: `sha256:${"b".repeat(64)}`
        }
      ],
      kind: "digitalocean-api"
    },
    walArchive: {
      enabled: true,
      retentionDays: 7
    },
    ...overrides
  };
}

describe("database provider recovery evidence path guard", () => {
  it("keeps provider recovery evidence under work by default", () => {
    expect(resolveDatabaseProviderRecoveryEvidencePath(undefined, { rootDir })).toEqual({
      path: path.join(rootDir, DEFAULT_DATABASE_PROVIDER_RECOVERY_EVIDENCE_PATH),
      relativePath: DEFAULT_DATABASE_PROVIDER_RECOVERY_EVIDENCE_PATH
    });
  });

  it("rejects provider recovery evidence paths outside work", () => {
    expect(
      resolveDatabaseProviderRecoveryEvidencePath("/Users/operator/provider-evidence.json", {
        rootDir
      })
    ).toMatchObject({
      error: "Provider recovery evidence path must stay under work/."
    });
    expect(
      resolveDatabaseProviderRecoveryEvidencePath("https://example.com/evidence.json", {
        rootDir
      })
    ).toEqual({
      error: "Provider recovery evidence path must be a local JSON artifact."
    });
  });
});

describe("database provider recovery evidence guard", () => {
  it("accepts provider-backed PITR/WAL evidence with fresh latest restorable time", () => {
    expect(
      buildDatabaseProviderRecoveryEvidenceGate(providerRecoveryFixture(), {
        now: "2026-06-29T11:00:00.000Z"
      })
    ).toMatchObject({
      issues: [],
      latestRestorableTime: "2026-06-29T10:55:00.000Z",
      provider: "digitalocean_managed_postgres",
      providerRetentionDays: 7,
      status: "valid",
      walRetentionDays: 7
    });
  });

  it("rejects stale provider evidence and expired manifests", () => {
    expect(
      buildDatabaseProviderRecoveryEvidenceGate(
        providerRecoveryFixture({
          capturedAt: "2026-06-29T09:00:00.000Z",
          expiresAt: "2026-06-29T10:00:00.000Z"
        }),
        {
          maxAgeMinutes: 30,
          now: "2026-06-29T11:00:00.000Z"
        }
      ).issues
    ).toEqual(
      expect.arrayContaining([
        "provider-recovery-evidence-expired",
        "provider-recovery-evidence-stale"
      ])
    );
  });

  it("rejects latest restorable time outside the RPO window", () => {
    expect(
      buildDatabaseProviderRecoveryEvidenceGate(
        providerRecoveryFixture({
          pitr: {
            enabled: true,
            latestRestorableTime: "2026-06-29T10:30:00.000Z",
            retentionDays: 7,
            rpoMinutes: 15,
            rtoMinutes: 30
          }
        }),
        {
          maxRpoMinutes: 15,
          now: "2026-06-29T11:00:00.000Z"
        }
      ).issues
    ).toContain("latest-restorable-time-outside-rpo");
  });

  it("rejects disabled PITR or WAL archival", () => {
    expect(
      buildDatabaseProviderRecoveryEvidenceGate(
        providerRecoveryFixture({
          pitr: {
            enabled: false,
            latestRestorableTime: "2026-06-29T10:55:00.000Z",
            retentionDays: 7,
            rpoMinutes: 15,
            rtoMinutes: 30
          },
          walArchive: {
            enabled: false,
            retentionDays: 7
          }
        }),
        {
          now: "2026-06-29T11:00:00.000Z"
        }
      ).issues
    ).toEqual(expect.arrayContaining(["pitr-not-enabled", "wal-archive-not-enabled"]));
  });

  it("rejects raw provider secrets, endpoints, and connection strings", () => {
    expect(
      buildDatabaseProviderRecoveryEvidenceGate(
        providerRecoveryFixture({
          database: {
            clusterIdSha256: `sha256:${"c".repeat(64)}`,
            engine: "pg",
            host: "prod-postgres-do-user-1.db.ondigitalocean.com",
            productDatabaseName: "digentra_classroom",
            region: "nyc3"
          },
          source: {
            capturedBy: "github-actions",
            evidenceArtifacts: [
              {
                label: "digitalocean-database-cluster",
                path: "work/provider-recovery/digitalocean-cluster.json",
                sha256: `sha256:${"a".repeat(64)}`
              }
            ],
            kind: "digitalocean-api",
            token: "dop_v1_should_not_be_here"
          }
        }),
        {
          now: "2026-06-29T11:00:00.000Z"
        }
      ).issues
    ).toEqual(
      expect.arrayContaining([
        "secret-like-key:database.host",
        "secret-like-key:source.token",
        "secret-like-value:database.host",
        "secret-like-value:source.token"
      ])
    );
  });

  it("rejects provider evidence without digest-pinned source artifacts", () => {
    expect(
      buildDatabaseProviderRecoveryEvidenceGate(
        providerRecoveryFixture({
          source: {
            capturedBy: "github-actions",
            evidenceArtifacts: [
              {
                label: "digitalocean-database-cluster",
                path: "work/provider-recovery/digitalocean-cluster.txt",
                sha256: "not-a-sha"
              }
            ],
            kind: "digitalocean-api"
          }
        }),
        {
          now: "2026-06-29T11:00:00.000Z"
        }
      ).issues
    ).toEqual(
      expect.arrayContaining([
        "invalid-provider-evidence-artifact-path:0",
        "invalid-provider-evidence-artifact-sha256:0"
      ])
    );
  });
});
