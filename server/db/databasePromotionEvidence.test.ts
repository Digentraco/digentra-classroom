import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  buildGeneratedReportGateEvidence,
  buildPromotionEvidenceHistoryArtifact,
  buildPromotionEvidenceProvenance,
  buildPromotionEvidenceFreshness,
  buildRestoreDrillCadenceEvidence,
  latestPromotionEvidenceTimestamp,
  promotionEvidenceProvenanceFingerprint,
  promotionEvidenceMaxAgeMinutes,
  resolvePromotionEvidencePath,
  writePromotionEvidenceHistory
} from "../../scripts/verify/enterprise-database-promotion-evidence-contract.mjs";

const rootDir = process.cwd();

describe("database promotion evidence path guard", () => {
  it("accepts JSON evidence artifacts under the workspace work directory", () => {
    const relative = resolvePromotionEvidencePath(
      "work/enterprise-database-readiness-report.json"
    );
    const absolute = resolvePromotionEvidencePath(
      path.join(rootDir, "work", "database-backups", "backup.manifest.json")
    );

    expect(relative).toEqual({
      path: path.join(rootDir, "work", "enterprise-database-readiness-report.json"),
      relativePath: "work/enterprise-database-readiness-report.json"
    });
    expect(absolute).toEqual({
      path: path.join(rootDir, "work", "database-backups", "backup.manifest.json"),
      relativePath: "work/database-backups/backup.manifest.json"
    });
  });

  it("rejects promotion evidence paths outside work", () => {
    const outside = resolvePromotionEvidencePath("/Users/operator/private/prod.manifest.json");
    const traversal = resolvePromotionEvidencePath("../work/evil.manifest.json");
    const sourceTree = resolvePromotionEvidencePath("docs/enterprise-postgres-foundation.md");

    expect(outside.error).toBe("Promotion evidence path must stay under work/.");
    expect(traversal.error).toBe("Promotion evidence path must stay under work/.");
    expect(sourceTree.error).toBe("Promotion evidence path must stay under work/.");
  });

  it("rejects non-local or non-JSON promotion evidence paths", () => {
    const remote = resolvePromotionEvidencePath("https://example.com/evidence.json");
    const nonJson = resolvePromotionEvidencePath("work/database-backups/latest.dump");

    expect(remote).toEqual({
      error: "Promotion evidence path must be a local JSON artifact."
    });
    expect(nonJson).toEqual({
      error: "Promotion evidence path must be a JSON artifact.",
      path: path.join(rootDir, "work", "database-backups", "latest.dump")
    });
  });
});

describe("database promotion evidence freshness guard", () => {
  it("uses the latest nested evidence timestamp for promotion freshness", () => {
    const latest = latestPromotionEvidenceTimestamp({
      generatedAt: "2026-06-18T10:00:00.000Z",
      restoreDrill: {
        testedAt: "2026-06-18T10:10:00.000Z"
      },
      writes: [
        {
          completedAt: "2026-06-18T10:05:00.000Z"
        }
      ]
    });

    expect(latest).toEqual({
      key: "testedAt",
      timestamp: "2026-06-18T10:10:00.000Z",
      timestampMs: Date.parse("2026-06-18T10:10:00.000Z")
    });
  });

  it("marks promotion evidence artifacts stale when they exceed the max age", () => {
    const freshness = buildPromotionEvidenceFreshness(
      [
        {
          data: { generatedAt: "2026-06-18T10:00:00.000Z" },
          relativePath: "work/enterprise-database-readiness-report.json"
        },
        {
          data: { restoreDrill: { testedAt: "2026-06-18T10:59:00.000Z" } },
          relativePath: "work/database-restore-drills/latest.manifest.json"
        }
      ],
      {
        maxAgeMinutes: 30,
        now: "2026-06-18T11:00:00.000Z"
      }
    );

    expect(freshness).toEqual({
      artifacts: [
        {
          ageMinutes: 60,
          path: "work/enterprise-database-readiness-report.json",
          status: "stale",
          timestamp: "2026-06-18T10:00:00.000Z",
          timestampField: "generatedAt"
        },
        {
          ageMinutes: 1,
          path: "work/database-restore-drills/latest.manifest.json",
          status: "fresh",
          timestamp: "2026-06-18T10:59:00.000Z",
          timestampField: "testedAt"
        }
      ],
      maxAgeMinutes: 30
    });
  });

  it("marks missing or timestamp-less promotion evidence as invalid", () => {
    const freshness = buildPromotionEvidenceFreshness(
      [
        {
          error: "missing",
          relativePath: "work/missing.json"
        },
        {
          data: { ok: true },
          relativePath: "work/no-timestamp.json"
        }
      ],
      {
        maxAgeMinutes: 60,
        now: "2026-06-18T11:00:00.000Z"
      }
    );

    expect(freshness.artifacts).toEqual([
      {
        path: "work/missing.json",
        status: "missing"
      },
      {
        path: "work/no-timestamp.json",
        status: "missing-timestamp"
      }
    ]);
  });

  it("uses DATABASE_OPERATIONS_EVIDENCE_MAX_AGE_MINUTES for promotion freshness", () => {
    const explicitMaxAgeEnv: NodeJS.ProcessEnv = {
      DATABASE_OPERATIONS_EVIDENCE_MAX_AGE_MINUTES: "45",
      NODE_ENV: "test"
    };
    const invalidMaxAgeEnv: NodeJS.ProcessEnv = {
      DATABASE_OPERATIONS_EVIDENCE_MAX_AGE_MINUTES: "invalid",
      NODE_ENV: "test"
    };

    expect(promotionEvidenceMaxAgeMinutes(explicitMaxAgeEnv)).toBe(45);
    expect(
      promotionEvidenceMaxAgeMinutes(invalidMaxAgeEnv)
    ).toBe(60);
  });
});

describe("database promotion generated report gate guard", () => {
  it("marks generated report gate evidence valid when every item passes", () => {
    expect(
      buildGeneratedReportGateEvidence(
        {
          ok: true,
          results: [
            { name: "postgres-live-env", status: "passed" },
            { name: "enterprise-db-live", status: "passed" }
          ],
          summary: {
            failed: 0,
            passed: 2,
            total: 2
          }
        },
        {
          requiredPassedNames: ["postgres-live-env", "enterprise-db-live"]
        }
      )
    ).toMatchObject({
      status: "valid",
      totalItems: 2
    });
  });

  it("rejects generated report threshold bypasses with failed items", () => {
    const report = {
      ok: true,
      checks: [
        ...Array.from({ length: 73 }, (_, index) => ({
          name: `legacy-passed-${index}`,
          status: "passed"
        })),
        {
          name: "new-required-database-proof",
          status: "failed"
        }
      ],
      summary: {
        failed: 1,
        passed: 73,
        total: 74
      }
    };

    expect(buildGeneratedReportGateEvidence(report)).toMatchObject({
      failedItems: [
        {
          name: "new-required-database-proof",
          status: "failed"
        }
      ],
      status: "failed-report-items"
    });
  });

  it("rejects generated report summary count mismatches", () => {
    expect(
      buildGeneratedReportGateEvidence({
        ok: true,
        results: [
          { name: "postgres-live-env", status: "passed" },
          { name: "enterprise-db-live", status: "passed" }
        ],
        summary: {
          failed: 0,
          passed: 3,
          total: 2
        }
      })
    ).toMatchObject({
      status: "summary-count-mismatch",
      summaryMismatches: [
        {
          actual: 2,
          expected: 3,
          field: "summary.passed"
        }
      ]
    });
  });

  it("rejects generated reports with missing summary counts", () => {
    expect(
      buildGeneratedReportGateEvidence({
        ok: true,
        results: [
          { name: "postgres-live-env", status: "passed" },
          { name: "enterprise-db-live", status: "passed" }
        ]
      })
    ).toMatchObject({
      missingSummaryFields: ["failed", "passed", "total"],
      status: "missing-summary-counts",
      totalItems: 2
    });
  });

  it("rejects generated reports with missing or duplicate item names", () => {
    expect(
      buildGeneratedReportGateEvidence({
        ok: true,
        results: [
          { name: "postgres-live-env", status: "passed" },
          { name: "postgres-live-env", status: "passed" },
          { name: " ", status: "passed" }
        ],
        summary: {
          failed: 0,
          passed: 3,
          total: 3
        }
      })
    ).toMatchObject({
      duplicateItemNames: ["postgres-live-env"],
      missingItemNameIndexes: [2],
      status: "invalid-report-item-names",
      totalItems: 3
    });
  });

  it("accepts generated reports with an explicit production summary shape", () => {
    expect(
      buildGeneratedReportGateEvidence(
        {
          ok: true,
          results: [
            { name: "postgres-live-env", status: "passed" },
            { name: "enterprise-db-live", status: "passed" }
          ],
          summary: {
            failedRequired: 0,
            passed: 2,
            skipped: 0,
            total: 2
          }
        },
        {
          requiredPassedNames: ["postgres-live-env", "enterprise-db-live"],
          requiredSummaryFields: ["failedRequired", "passed", "skipped", "total"]
        }
      )
    ).toMatchObject({
      status: "valid",
      totalItems: 2
    });
  });
});

describe("database promotion restore drill cadence guard", () => {
  const cadenceFixture = {
    backupManifest: {
      restoreDrillCadenceDays: 30
    },
    databaseOperationsArchive: {
      restoreDrill: {
        nextDueAt: "2026-07-18T10:10:00.000Z",
        restoreDrillCadenceDays: 30,
        testedAt: "2026-06-18T10:10:00.000Z"
      }
    },
    restoreReport: {
      createdAt: "2026-06-18T10:10:00.000Z"
    }
  };

  it("marks restore drill cadence evidence valid before the next due date", () => {
    expect(
      buildRestoreDrillCadenceEvidence(cadenceFixture, {
        now: "2026-07-18T10:09:59.000Z"
      })
    ).toMatchObject({
      cadenceDays: 30,
      expectedNextDueAt: "2026-07-18T10:10:00.000Z",
      status: "valid",
      testedAt: "2026-06-18T10:10:00.000Z"
    });
  });

  it("marks restore drill cadence evidence overdue after the next due date", () => {
    expect(
      buildRestoreDrillCadenceEvidence(cadenceFixture, {
        now: "2026-07-18T10:10:01.000Z"
      })
    ).toMatchObject({
      expectedNextDueAt: "2026-07-18T10:10:00.000Z",
      status: "overdue"
    });
  });

  it("rejects mismatched restore drill next due evidence", () => {
    expect(
      buildRestoreDrillCadenceEvidence(
        {
          ...cadenceFixture,
          databaseOperationsArchive: {
            restoreDrill: {
              ...cadenceFixture.databaseOperationsArchive.restoreDrill,
              nextDueAt: "2026-07-20T10:10:00.000Z"
            }
          }
        },
        {
          now: "2026-07-01T10:10:00.000Z"
        }
      )
    ).toMatchObject({
      expectedNextDueAt: "2026-07-18T10:10:00.000Z",
      recordedNextDueAt: "2026-07-20T10:10:00.000Z",
      status: "mismatched-next-due-at"
    });
  });
});

const baseReleaseProvenance = {
  ci: {
    provider: "local"
  },
  generatedBy: "test",
  schema: "digentra-release-provenance-v1",
  source: {
    dirtyWorktree: false,
    gitBranch: "main",
    gitHead: "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
    packageLockSha256: `sha256:${"b".repeat(64)}`
  }
};

describe("database promotion evidence release provenance guard", () => {
  it("requires every promotion artifact to carry matching release provenance", () => {
    const provenance = buildPromotionEvidenceProvenance([
      {
        data: { releaseProvenance: baseReleaseProvenance },
        relativePath: "work/enterprise-database-readiness-report.json"
      },
      {
        data: {
          releaseProvenance: {
            ...baseReleaseProvenance,
            generatedBy: "different-writer"
          }
        },
        relativePath: "work/enterprise-database-completion-report.json"
      }
    ]);

    expect(provenance.artifacts.map((artifact: { status: string }) => artifact.status)).toEqual([
      "matched",
      "matched"
    ]);
    expect(promotionEvidenceProvenanceFingerprint(baseReleaseProvenance)).toBe(
      promotionEvidenceProvenanceFingerprint({
        ...baseReleaseProvenance,
        generatedBy: "different-writer"
      })
    );
  });

  it("rejects promotion evidence artifacts from a different git head", () => {
    const provenance = buildPromotionEvidenceProvenance([
      {
        data: { releaseProvenance: baseReleaseProvenance },
        relativePath: "work/enterprise-database-readiness-report.json"
      },
      {
        data: {
          releaseProvenance: {
            ...baseReleaseProvenance,
            source: {
              ...baseReleaseProvenance.source,
              gitHead: "cccccccccccccccccccccccccccccccccccccccc"
            }
          }
        },
        relativePath: "work/enterprise-production-readiness-report.json"
      },
      {
        data: {},
        relativePath: "work/database-restore-drills/latest.manifest.json"
      }
    ]);

    expect(provenance.artifacts.map((artifact: { status: string }) => artifact.status)).toEqual([
      "matched",
      "mismatched",
      "missing-provenance"
    ]);
  });

  it("rejects promotion evidence artifacts that do not match the current git head", () => {
    const provenance = buildPromotionEvidenceProvenance(
      [
        {
          data: { releaseProvenance: baseReleaseProvenance },
          relativePath: "work/enterprise-database-readiness-report.json"
        }
      ],
      {
        currentProvenance: {
          ...baseReleaseProvenance,
          source: {
            ...baseReleaseProvenance.source,
            gitHead: "dddddddddddddddddddddddddddddddddddddddd"
          }
        }
      }
    );

    expect(provenance.currentStatus).toBe("valid");
    expect(provenance.artifacts.map((artifact: { status: string }) => artifact.status)).toEqual([
      "mismatched"
    ]);
  });
});

function promotionReportFixture() {
  return {
    generatedAt: "2026-06-18T12:00:00.000Z",
    ok: true,
    releaseProvenance: baseReleaseProvenance,
    reportPath: "work/enterprise-database-promotion-evidence-report.json",
    results: [],
    summary: {
      failed: 0,
      passed: 1,
      total: 1
    }
  };
}

describe("database promotion evidence immutable history", () => {
  it("writes immutable promotion evidence history snapshots", () => {
    const artifact = buildPromotionEvidenceHistoryArtifact(promotionReportFixture(), {
      archivedAt: "2026-06-18T12:01:00.000Z"
    });

    expect(artifact).toMatchObject({
      relativePath:
        "work/database-promotion-evidence-history/aaaaaaaaaaaa-2026-06-18t12-00-00-000z.json",
      schema: "digentra-promotion-evidence-history-v1",
      status: "ready"
    });
    expect(artifact.sha256).toMatch(/^sha256:[a-f0-9]{64}$/u);
    expect(artifact.snapshot).toMatchObject({
      archivedAt: "2026-06-18T12:01:00.000Z",
      immutable: {
        overwritePolicy: "fail-if-exists",
        writeMode: "create-only"
      },
      promotionReport: {
        reportPath: "work/enterprise-database-promotion-evidence-report.json"
      }
    });
  });

  it("rejects duplicate promotion evidence history snapshots", async () => {
    const tempRoot = await fs.mkdtemp(path.join(os.tmpdir(), "promotion-history-"));

    try {
      const first = await writePromotionEvidenceHistory(promotionReportFixture(), {
        archivedAt: "2026-06-18T12:01:00.000Z",
        rootDir: tempRoot
      });
      const second = await writePromotionEvidenceHistory(promotionReportFixture(), {
        archivedAt: "2026-06-18T12:01:00.000Z",
        rootDir: tempRoot
      });

      expect(first).toMatchObject({
        immutable: {
          overwritePolicy: "fail-if-exists",
          writeMode: "create-only"
        },
        status: "written"
      });
      expect(second).toMatchObject({
        relativePath: first.relativePath,
        status: "write-failed"
      });
      expect(second.error).toContain("EEXIST");
    } finally {
      await fs.rm(tempRoot, { force: true, recursive: true });
    }
  });
});
