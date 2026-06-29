import { describe, expect, it } from "vitest";
import {
  assertRestoreDrillSafety,
  buildMigrationChecksumParityEvidence,
  buildRestoreTimingEvidence,
  isProductionRestoreMode,
  parseRestoreDrillArgs,
  redactRestoreDrillText,
  resolveRestoreDrillConnectionUrls,
  restoreDrillDatabaseSummary,
  restoreDrillEvidencePath,
  validateEvidence
} from "../../scripts/db/run-logical-restore-drill.mjs";

const productionEnv: NodeJS.ProcessEnv = {
  APP_ENV: "production",
  DATABASE_RESTORE_ADMIN_URL: "postgres://restore_admin:secret@db.example:5432/postgres",
  DATABASE_RESTORE_DRIVER: "pg_restore",
  DATABASE_RESTORE_URL: "postgres://digentra_restore:secret@db.example:5432/postgres",
  DB_RESTORE_ROLE: "digentra_restore",
  NODE_ENV: "production"
};

const developmentEnv: NodeJS.ProcessEnv = {
  APP_ENV: "development",
  NODE_ENV: "test"
};

describe("logical restore drill safety", () => {
  it("detects production restore drill mode from server runtime env", () => {
    expect(isProductionRestoreMode(productionEnv)).toBe(true);
    expect(isProductionRestoreMode(developmentEnv)).toBe(false);
  });

  it("forbids plaintext, local backup creation, and retained databases in production", () => {
    const plaintextArgs = parseRestoreDrillArgs(
      ["--allow-plaintext-backup", "--backup-file=work/plain.dump"],
      productionEnv
    );
    const createBackupArgs = parseRestoreDrillArgs(["--create-backup"], productionEnv);
    const keepDatabaseArgs = parseRestoreDrillArgs(
      ["--keep-database", "--manifest=work/database-backups/backup.manifest.json"],
      productionEnv
    );

    expect(plaintextArgs.requireEncryptedBackup).toBe(false);
    expect(() => assertRestoreDrillSafety(plaintextArgs, productionEnv)).toThrow(
      "--allow-plaintext-backup is not allowed in production restore drill mode."
    );
    expect(() => assertRestoreDrillSafety(createBackupArgs, productionEnv)).toThrow(
      "Production restore drills must use an existing encrypted backup manifest."
    );
    expect(() => assertRestoreDrillSafety(keepDatabaseArgs, productionEnv)).toThrow(
      "--keep-database is not allowed in production restore drill mode."
    );
  });

  it("allows local plaintext drills outside production", () => {
    const args = parseRestoreDrillArgs(
      ["--allow-plaintext-backup", "--backup-file=work/plain.dump"],
      developmentEnv
    );

    expect(args.requireEncryptedBackup).toBe(false);
    expect(() => assertRestoreDrillSafety(args, developmentEnv)).not.toThrow();
  });

  it("requires a separate production restore admin URL instead of granting CREATEDB to the restore role", () => {
    const missingAdminEnv = {
      ...productionEnv,
      DATABASE_RESTORE_ADMIN_URL: ""
    };
    const reusedRestoreRoleEnv = {
      ...productionEnv,
      DATABASE_RESTORE_ADMIN_URL: productionEnv.DATABASE_RESTORE_URL
    };

    expect(() => resolveRestoreDrillConnectionUrls(missingAdminEnv)).toThrow(
      "DATABASE_RESTORE_ADMIN_URL is required for production restore drills"
    );
    expect(() => resolveRestoreDrillConnectionUrls(reusedRestoreRoleEnv)).toThrow(
      "DATABASE_RESTORE_ADMIN_URL must not authenticate as the restore role."
    );
    expect(resolveRestoreDrillConnectionUrls(productionEnv)).toMatchObject({
      adminUrl: productionEnv.DATABASE_RESTORE_ADMIN_URL,
      restoreRole: "digentra_restore",
      restoreUrl: productionEnv.DATABASE_RESTORE_URL
    });
  });

  it("redacts restore drill URLs, credentials, and absolute paths before report persistence", () => {
    const standaloneCredentialUrl =
      "postgresql://reader:" + "token" + "@db.internal.example:5432/prod";
    const redacted = redactRestoreDrillText(
      "DATABASE_URL=postgres://restore:secret@db.internal.example:5432/prod " +
        "PGPASSWORD=super-secret " +
        "/Users/operator/private/prod.dump " +
        standaloneCredentialUrl
    );

    expect(redacted).toContain("DATABASE_URL=[redacted]");
    expect(redacted).toContain("PGPASSWORD=[redacted]");
    expect(redacted).not.toContain("restore:secret");
    expect(redacted).not.toContain("db.internal.example");
    expect(redacted).not.toContain("/Users/operator");
    expect(redacted).not.toContain("reader:token");
  });

  it("keeps restore drill evidence paths workspace-relative or external-basename only", () => {
    expect(restoreDrillEvidencePath("work/database-restore-drills/latest.manifest.json")).toBe(
      "work/database-restore-drills/latest.manifest.json"
    );
    expect(restoreDrillEvidencePath("/Users/operator/private/prod.dump")).toBe("external/prod.dump");
  });

  it("redacts restore drill database summaries before report persistence", () => {
    const summary = restoreDrillDatabaseSummary(
      "postgres://restore:secret@db.internal.example:5432/digentra_restore_drill_prod_secret_12345678"
    );

    expect(summary).toEqual({
      database: "digentra_restore_drill_[redacted]",
      host: "[redacted]",
      port: "[redacted]",
      username: "[redacted]"
    });
    expect(JSON.stringify(summary)).not.toContain("prod_secret");
    expect(JSON.stringify(summary)).not.toContain("secret");
    expect(JSON.stringify(summary)).not.toContain("db.internal.example");
    expect(JSON.stringify(summary)).not.toContain("5432");
  });

  it("requires restored migration checksums to match the immutable migration catalog", () => {
    const valid = buildMigrationChecksumParityEvidence({
      appliedMigrations: [
        { checksum: "a".repeat(64), name: "001_enterprise_foundation.sql" },
        { checksum: "b".repeat(64), name: "002_enterprise_seed.sql" }
      ],
      expectedMigrations: [
        { checksum: "a".repeat(64), name: "001_enterprise_foundation.sql" },
        { checksum: "b".repeat(64), name: "002_enterprise_seed.sql" }
      ]
    });
    const drift = buildMigrationChecksumParityEvidence({
      appliedMigrations: [
        { checksum: "0".repeat(64), name: "001_enterprise_foundation.sql" },
        { checksum: "z".repeat(64), name: "999_unknown.sql" }
      ],
      expectedMigrations: [
        { checksum: "a".repeat(64), name: "001_enterprise_foundation.sql" },
        { checksum: "b".repeat(64), name: "002_enterprise_seed.sql" }
      ]
    });

    expect(valid).toMatchObject({
      appliedCount: 2,
      expectedCount: 2,
      matchedCount: 2,
      status: "valid"
    });
    expect(drift).toMatchObject({
      issues: expect.arrayContaining([
        "missing-applied-migrations",
        "unknown-applied-migrations",
        "migration-checksum-mismatch"
      ]),
      status: "invalid"
    });
  });

  it("records measured restore RTO and fails when the drill exceeds the target", () => {
    expect(
      buildRestoreTimingEvidence({
        completedAt: "2026-06-29T12:10:00.000Z",
        durationMs: 10 * 60 * 1000,
        startedAt: "2026-06-29T12:00:00.000Z",
        targetMinutes: 30
      })
    ).toMatchObject({
      rtoMinutes: 10,
      rtoTargetMinutes: 30,
      status: "valid"
    });
    expect(
      buildRestoreTimingEvidence({
        completedAt: "2026-06-29T12:31:00.000Z",
        durationMs: 31 * 60 * 1000,
        startedAt: "2026-06-29T12:00:00.000Z",
        targetMinutes: 30
      })
    ).toMatchObject({
      issues: expect.arrayContaining(["restore-duration-exceeds-rto"]),
      status: "invalid"
    });
  });

  it("rejects restored database evidence without checksum, tenant sample, app smoke, and RTO proof", () => {
    const baseEvidence = {
      appSmoke: { status: "valid" },
      extensions: ["citext", "pgcrypto"],
      migrationChecksumParity: {
        appliedCount: 104,
        expectedCount: 104,
        matchedCount: 104,
        status: "valid"
      },
      migrationCount: 104,
      policyCount: 60,
      restoreTiming: {
        rtoMinutes: 5,
        rtoTargetMinutes: 30,
        status: "valid"
      },
      rlsEnabledTables: 40,
      tableCount: 42,
      tenantSampleIntegrity: {
        nonDeletedTenantCount: 1,
        samples: [{ userCount: 1 }],
        status: "valid"
      }
    };

    expect(validateEvidence(baseEvidence)).toEqual([]);
    expect(() =>
      validateEvidence({
        ...baseEvidence,
        appSmoke: { status: "invalid" }
      })
    ).toThrow("restored-app-smoke-invalid");
    expect(() =>
      validateEvidence({
        ...baseEvidence,
        tenantSampleIntegrity: { status: "invalid" }
      })
    ).toThrow("tenant-sample-integrity-invalid");
    expect(() =>
      validateEvidence({
        ...baseEvidence,
        migrationChecksumParity: { status: "invalid" }
      })
    ).toThrow("migration-checksum-parity-invalid");
    expect(() =>
      validateEvidence({
        ...baseEvidence,
        restoreTiming: { status: "invalid" }
      })
    ).toThrow("restore-rto-invalid");
  });
});
