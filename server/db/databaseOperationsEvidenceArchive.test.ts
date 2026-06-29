import { describe, expect, it } from "vitest";
import fs from "fs/promises";
import os from "os";
import path from "path";
import {
  buildDatabaseOperationsEvidenceArchive,
  buildBackupEvidencePayload,
  buildRestoreDrillEvidencePayload,
  parseDatabaseOperationsEvidenceArchiveArgs,
  redactDatabaseOperationsEvidenceText,
  restoreDrillNextDueAt
} from "../../scripts/db/archiveDatabaseOperationsEvidence";

function recentIsoDate(offsetMs = 0): string {
  return new Date(Date.now() + offsetMs).toISOString();
}

async function writeJson(filePath: string, value: unknown): Promise<void> {
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  await fs.writeFile(filePath, `${JSON.stringify(value, null, 2)}\n`, "utf8");
}

describe("database operations evidence archive mapping", () => {
  it("requires explicit tenant authority before writing database operations evidence", () => {
    expect(
      parseDatabaseOperationsEvidenceArchiveArgs(["--dry-run"], {})
    ).toMatchObject({
      dryRun: true,
      tenantExternalKey: "tenant_northview"
    });

    expect(() => parseDatabaseOperationsEvidenceArchiveArgs([], {})).toThrow(
      "before archiving database operations evidence to PostgreSQL"
    );

    expect(
      parseDatabaseOperationsEvidenceArchiveArgs([], {
        ENTERPRISE_EVIDENCE_TENANT_ID: " tenant_evidence "
      })
    ).toMatchObject({
      dryRun: false,
      tenantExternalKey: "tenant_evidence"
    });

    expect(
      parseDatabaseOperationsEvidenceArchiveArgs(["--tenant-id=tenant_cli"], {})
    ).toMatchObject({
      dryRun: false,
      tenantExternalKey: "tenant_cli"
    });
  });

  it("maps a logical backup manifest into an enterprise continuity backup record", () => {
    const backup = buildBackupEvidencePayload({
      manifest: {
        command: { driver: "docker" },
        createdAt: "2026-06-17T21:00:00.000Z",
        database: {
          database: "digentra_classroom",
          host: "db.digentra.example",
          port: "5432",
          username: "digentra_backup"
        },
        files: {
          encryptedDump: {
            byteSize: 123456,
            encryption: { algorithm: "aes-256-gcm" },
            path: "work/database-backups/digentra.dump.enc",
            sha256: "a".repeat(64)
          }
        },
        rpoMinutes: 15
      },
      manifestPath: "/repo/work/database-backups/digentra.manifest.json",
      recoveredRecords: 847,
      tenantExternalKey: "tenant_northview"
    });

    expect(backup).toMatchObject({
      checksum: `sha256:${"a".repeat(64)}`,
      encrypted: true,
      id: `db_backup_${"a".repeat(16)}`,
      recordCount: 847,
      rpoMinutes: 15,
      scope: "tenant_state",
      status: "completed",
      storageRegion: "managed-postgres-logical-backup",
      tenantId: "tenant_northview"
    });
    expect(backup.evidence).toEqual(
      expect.arrayContaining([
        "Backup driver: docker.",
        "Backup artifact encrypted with aes-256-gcm.",
        "Backup artifact size: 123456 bytes."
      ])
    );
  });

  it("maps a disposable restore drill report into an enterprise restore drill record", () => {
    const restoreDrill = buildRestoreDrillEvidencePayload({
      backupRunId: "db_backup_aaaaaaaaaaaaaaaa",
      report: {
        createdAt: "2026-06-17T21:05:00.000Z",
        database: {
          dropped: true,
          target: { database: "digentra_restore_drill_mqil93pi_yux68d57" }
        },
        driver: "docker",
        evidence: {
          appSmoke: { status: "valid" },
          extensions: ["citext", "pgcrypto"],
          migrationChecksumParity: {
            appliedCount: 104,
            expectedCount: 104,
            matchedCount: 104,
            status: "valid"
          },
          migrationCount: 9,
          policyCount: 23,
          restoreTiming: {
            rtoMinutes: 6.5,
            rtoTargetMinutes: 30,
            status: "valid"
          },
          rlsEnabledTables: 23,
          rowCounts: {
            enterprise_audit_log: 637,
            enterprise_operational_records: 205,
            enterprise_tenants: 17
          },
          tableCount: 25,
          tenantSampleIntegrity: {
            nonDeletedTenantCount: 17,
            samples: [{ userCount: 1 }],
            status: "valid"
          }
        },
        ok: true,
        restore: { tocEntries: 250 }
      },
      reportPath: "/repo/work/database-restore-drills/drill.manifest.json",
      restoreDrillCadenceDays: 30,
      tenantExternalKey: "tenant_northview"
    });

    expect(restoreDrill).toMatchObject({
      backupRunId: "db_backup_aaaaaaaaaaaaaaaa",
      recoveredRecords: 859,
      restoreDrillCadenceDays: 30,
      nextDueAt: "2026-07-17T21:05:00.000Z",
      rtoMinutes: 6.5,
      status: "passed",
      tenantId: "tenant_northview",
      testedByName: "Digentra enterprise database gate"
    });
    expect(restoreDrill.id).toMatch(/^db_restore_[a-f0-9]{16}$/);
    expect(restoreDrill.validationSummary).toContain("25 enterprise tables");
    expect(restoreDrill.validationSummary).toContain("104 migration checksum matches");
    expect(restoreDrill.evidence).toEqual(
      expect.arrayContaining([
        "Disposable restore database dropped: true.",
        "pg_restore driver: docker.",
        "TOC entries validated: 250.",
        "Migration checksum parity: valid.",
        "Tenant sample integrity: valid.",
        "Restored app smoke: valid.",
        "Measured restore RTO: 6.5 minute(s).",
        "Recovered row count: 859.",
        "Next restore drill due by 2026-07-17T21:05:00.000Z on a 30-day cadence."
      ])
    );
  });

  it("computes restore drill cadence due dates from tested evidence", () => {
    expect(restoreDrillNextDueAt("2026-06-18T10:10:00.000Z", 30)).toBe(
      "2026-07-18T10:10:00.000Z"
    );
    expect(restoreDrillNextDueAt("invalid", 30)).toBeUndefined();
    expect(restoreDrillNextDueAt("2026-06-18T10:10:00.000Z", 0)).toBeUndefined();
  });

  it("redacts database operation paths, connection strings, and target names before archival", () => {
    const backup = buildBackupEvidencePayload({
      manifest: {
        command: { driver: "pg_dump" },
        createdAt: "2026-06-18T08:00:00.000Z",
        database: {
          database: "digentra_classroom_prod",
          host: "db.internal.example",
          port: "5432",
          username: "digentra_backup"
        },
        files: {
          dump: {
            byteSize: 99,
            path: "/Users/operator/private/digentra.dump",
            sha256: "b".repeat(64)
          }
        }
      },
      manifestPath: "/Users/operator/private/digentra.manifest.json",
      recoveredRecords: 12,
      tenantExternalKey: "tenant_enterprise"
    });
    const restoreDrill = buildRestoreDrillEvidencePayload({
      backupRunId: backup.id,
      report: {
        createdAt: "2026-06-18T08:05:00.000Z",
        database: {
          dropped: true,
          target: { database: "digentra_restore_drill_prod_secret_12345678" }
        },
        driver: "pg_restore",
        evidence: {
          appSmoke: { status: "valid" },
          migrationChecksumParity: {
            appliedCount: 104,
            expectedCount: 104,
            matchedCount: 104,
            status: "valid"
          },
          migrationCount: 18,
          policyCount: 25,
          restoreTiming: {
            rtoMinutes: 2.25,
            rtoTargetMinutes: 30,
            status: "valid"
          },
          rlsEnabledTables: 25,
          rowCounts: { enterprise_tenants: 12 },
          tableCount: 25,
          tenantSampleIntegrity: {
            nonDeletedTenantCount: 12,
            samples: [{ userCount: 1 }],
            status: "valid"
          }
        },
        ok: true,
        restore: { tocEntries: 120 }
      },
      reportPath: "/Users/operator/private/restore.manifest.json",
      tenantExternalKey: "tenant_enterprise"
    });
    const archivedJson = JSON.stringify({ backup, restoreDrill });

    expect(backup.storageRegion).toBe("managed-postgres-logical-backup");
    expect(backup.evidence.join("\n")).toContain("external/digentra.manifest.json");
    expect(restoreDrill.evidence.join("\n")).toContain("external/restore.manifest.json");
    expect(archivedJson).not.toContain("/Users/operator");
    expect(archivedJson).not.toContain("db.internal.example");
    expect(archivedJson).not.toContain("digentra_classroom_prod");
    expect(archivedJson).not.toContain("digentra_restore_drill_prod_secret_12345678");

    const redacted = redactDatabaseOperationsEvidenceText(
      "DATABASE_URL=postgres://digentra:secret@db.internal.example:5432/digentra /Users/operator/private/file.dump"
    );

    expect(redacted).toContain("DATABASE_URL=[redacted]");
    expect(redacted).not.toContain("secret@");
    expect(redacted).not.toContain("/Users/operator");
  });

  it("archives only fresh paired encrypted backup and restore drill evidence", async () => {
    const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "digentra-db-evidence-"));
    const backupManifestPath = path.join(tempDir, "backup.manifest.json");
    const encryptedPath = path.join(tempDir, "backup.dump.enc");
    const restoreReportPath = path.join(tempDir, "restore.manifest.json");
    const createdAt = recentIsoDate(-60_000);
    const backupManifest = {
      backupPolicy: "managed-postgres-pitr-plus-daily-logical-backup",
      command: { driver: "pg_dump" },
      createdAt,
      files: {
        encryptedDump: {
          byteSize: 128,
          encryption: { algorithm: "aes-256-gcm" },
          path: encryptedPath,
          sha256: "c".repeat(64)
        }
      },
      pitrEnabled: true,
      retentionDays: 35,
      restoreDrillCadenceDays: 30,
      rpoMinutes: 15,
      rtoMinutes: 30,
      walArchiveEnabled: true
    };
    const restoreReport = {
      backup: {
        byteSize: 128,
        encryptedPath,
        encryptedSource: true,
        manifestPath: backupManifestPath,
        source: "manifest-encrypted-dump",
        temporaryPlaintextDeleted: true
      },
      createdAt: recentIsoDate(-30_000),
      database: {
        dropped: true,
        target: { database: "digentra_restore_drill_test" }
      },
      driver: "pg_restore",
      evidence: {
        appSmoke: { status: "valid" },
        migrationChecksumParity: {
          appliedCount: 104,
          expectedCount: 104,
          matchedCount: 104,
          status: "valid"
        },
        migrationCount: 21,
        policyCount: 48,
        restoreTiming: {
          rtoMinutes: 4.75,
          rtoTargetMinutes: 30,
          status: "valid"
        },
        rlsEnabledTables: 24,
        rowCounts: { enterprise_tenants: 1 },
        tableCount: 26,
        tenantSampleIntegrity: {
          nonDeletedTenantCount: 1,
          samples: [{ userCount: 1 }],
          status: "valid"
        }
      },
      ok: true,
      restore: { tocEntries: 289 }
    };

    await writeJson(backupManifestPath, backupManifest);
    await writeJson(restoreReportPath, restoreReport);

    const archive = await buildDatabaseOperationsEvidenceArchive({
      backupManifestPath,
      dryRun: true,
      maxEvidenceAgeMinutes: 60,
      outputPath: path.join(tempDir, "archive.json"),
      restoreReportPath,
      tenantExternalKey: "tenant_northview"
    });

    expect(archive.evidenceMaxAgeMinutes).toBe(60);
    expect(archive.backup.encrypted).toBe(true);
    expect(archive.restoreDrillCadenceDays).toBe(30);
    expect(archive.restoreDrill.status).toBe("passed");
    expect(archive.restoreDrill.rtoMinutes).toBe(4.75);
    expect(archive.restoreDrill.nextDueAt).toBe(
      restoreDrillNextDueAt(restoreReport.createdAt, 30)
    );
  });

  it("rejects fresh restore evidence that lacks correctness proof", async () => {
    const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "digentra-db-evidence-weak-"));
    const backupManifestPath = path.join(tempDir, "backup.manifest.json");
    const encryptedPath = path.join(tempDir, "backup.dump.enc");
    const restoreReportPath = path.join(tempDir, "restore.manifest.json");
    const createdAt = recentIsoDate(-30_000);

    await writeJson(backupManifestPath, {
      backupPolicy: "managed-postgres-pitr-plus-daily-logical-backup",
      command: { driver: "pg_dump" },
      createdAt,
      files: {
        encryptedDump: {
          byteSize: 128,
          encryption: { algorithm: "aes-256-gcm" },
          path: encryptedPath,
          sha256: "f".repeat(64)
        }
      },
      pitrEnabled: true,
      retentionDays: 35,
      restoreDrillCadenceDays: 30,
      rpoMinutes: 15,
      rtoMinutes: 30,
      walArchiveEnabled: true
    });
    await writeJson(restoreReportPath, {
      backup: {
        byteSize: 128,
        encryptedPath,
        encryptedSource: true,
        manifestPath: backupManifestPath,
        source: "manifest-encrypted-dump",
        temporaryPlaintextDeleted: true
      },
      createdAt,
      database: {
        dropped: true,
        target: { database: "digentra_restore_drill_test" }
      },
      driver: "pg_restore",
      evidence: {
        migrationCount: 21,
        policyCount: 48,
        rlsEnabledTables: 24,
        rowCounts: { enterprise_tenants: 1 },
        tableCount: 26
      },
      ok: true,
      restore: { tocEntries: 289 }
    });

    await expect(
      buildDatabaseOperationsEvidenceArchive({
        backupManifestPath,
        dryRun: true,
        maxEvidenceAgeMinutes: 60,
        outputPath: path.join(tempDir, "archive.json"),
        restoreReportPath,
        tenantExternalKey: "tenant_northview"
      })
    ).rejects.toThrow("restore migration checksum parity");
  });

  it("rejects stale or unpaired database operations evidence before archival", async () => {
    const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "digentra-db-evidence-stale-"));
    const backupManifestPath = path.join(tempDir, "backup.manifest.json");
    const encryptedPath = path.join(tempDir, "backup.dump.enc");
    const restoreReportPath = path.join(tempDir, "restore.manifest.json");
    const staleCreatedAt = recentIsoDate(-2 * 60 * 60 * 1000);

    await writeJson(backupManifestPath, {
      backupPolicy: "managed-postgres-pitr-plus-daily-logical-backup",
      command: { driver: "pg_dump" },
      createdAt: staleCreatedAt,
      files: {
        encryptedDump: {
          byteSize: 128,
          encryption: { algorithm: "aes-256-gcm" },
          path: encryptedPath,
          sha256: "d".repeat(64)
        }
      },
      pitrEnabled: true,
      retentionDays: 35,
      restoreDrillCadenceDays: 30,
      rpoMinutes: 15,
      rtoMinutes: 30,
      walArchiveEnabled: true
    });
    await writeJson(restoreReportPath, {
      backup: {
        byteSize: 128,
        encryptedPath,
        encryptedSource: true,
        manifestPath: path.join(tempDir, "other-backup.manifest.json"),
        source: "manifest-encrypted-dump",
        temporaryPlaintextDeleted: true
      },
      createdAt: staleCreatedAt,
      database: { dropped: true },
      ok: true,
      restore: { tocEntries: 1 }
    });

    await expect(
      buildDatabaseOperationsEvidenceArchive({
        backupManifestPath,
        dryRun: true,
        maxEvidenceAgeMinutes: 60,
        outputPath: path.join(tempDir, "archive.json"),
        restoreReportPath,
        tenantExternalKey: "tenant_northview"
      })
    ).rejects.toThrow(/older than 60 minute|does not match/);
  });

  it("rejects backup manifests with non-positive restore drill cadence", async () => {
    const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "digentra-db-evidence-cadence-"));
    const backupManifestPath = path.join(tempDir, "backup.manifest.json");
    const encryptedPath = path.join(tempDir, "backup.dump.enc");
    const restoreReportPath = path.join(tempDir, "restore.manifest.json");
    const createdAt = recentIsoDate(-30_000);

    await writeJson(backupManifestPath, {
      backupPolicy: "managed-postgres-pitr-plus-daily-logical-backup",
      command: { driver: "pg_dump" },
      createdAt,
      files: {
        encryptedDump: {
          byteSize: 128,
          encryption: { algorithm: "aes-256-gcm" },
          path: encryptedPath,
          sha256: "e".repeat(64)
        }
      },
      pitrEnabled: true,
      retentionDays: 35,
      restoreDrillCadenceDays: 0,
      rpoMinutes: 15,
      rtoMinutes: 30,
      walArchiveEnabled: true
    });
    await writeJson(restoreReportPath, {
      backup: {
        byteSize: 128,
        encryptedPath,
        encryptedSource: true,
        manifestPath: backupManifestPath,
        source: "manifest-encrypted-dump",
        temporaryPlaintextDeleted: true
      },
      createdAt,
      database: { dropped: true },
      ok: true,
      restore: { tocEntries: 1 }
    });

    await expect(
      buildDatabaseOperationsEvidenceArchive({
        backupManifestPath,
        dryRun: true,
        maxEvidenceAgeMinutes: 60,
        outputPath: path.join(tempDir, "archive.json"),
        restoreReportPath,
        tenantExternalKey: "tenant_northview"
      })
    ).rejects.toThrow("restoreDrillCadenceDays");
  });
});
