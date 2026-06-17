import { describe, expect, it } from "vitest";
import {
  buildBackupEvidencePayload,
  buildRestoreDrillEvidencePayload
} from "../../scripts/db/archiveDatabaseOperationsEvidence";

describe("database operations evidence archive mapping", () => {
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
          extensions: ["citext", "pgcrypto"],
          migrationCount: 9,
          policyCount: 23,
          rlsEnabledTables: 23,
          rowCounts: {
            enterprise_audit_log: 637,
            enterprise_operational_records: 205,
            enterprise_tenants: 17
          },
          tableCount: 25
        },
        ok: true,
        restore: { tocEntries: 250 }
      },
      reportPath: "/repo/work/database-restore-drills/drill.manifest.json",
      tenantExternalKey: "tenant_northview"
    });

    expect(restoreDrill).toMatchObject({
      backupRunId: "db_backup_aaaaaaaaaaaaaaaa",
      id: "db_restore_digentra_restore_drill_mqil93pi_yux68d57",
      recoveredRecords: 859,
      status: "passed",
      tenantId: "tenant_northview",
      testedByName: "Digentra enterprise database gate"
    });
    expect(restoreDrill.validationSummary).toContain("25 enterprise tables");
    expect(restoreDrill.evidence).toEqual(
      expect.arrayContaining([
        "Disposable database digentra_restore_drill_mqil93pi_yux68d57 dropped: true.",
        "pg_restore driver: docker.",
        "TOC entries validated: 250.",
        "Recovered row count: 859."
      ])
    );
  });
});
