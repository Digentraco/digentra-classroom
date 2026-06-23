import { describe, expect, it } from "vitest";
import {
  assertRestoreDrillSafety,
  isProductionRestoreMode,
  parseRestoreDrillArgs,
  redactRestoreDrillText,
  resolveRestoreDrillConnectionUrls,
  restoreDrillDatabaseSummary,
  restoreDrillEvidencePath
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
});
