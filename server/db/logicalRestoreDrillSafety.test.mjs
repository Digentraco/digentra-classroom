import { describe, expect, it } from "vitest";
import {
  assertRestoreDrillSafety,
  isProductionRestoreMode,
  parseRestoreDrillArgs
} from "../../scripts/db/run-logical-restore-drill.mjs";

const productionEnv = {
  APP_ENV: "production",
  DATABASE_RESTORE_DRIVER: "pg_restore",
  NODE_ENV: "production"
};

describe("logical restore drill safety", () => {
  it("detects production restore drill mode from server runtime env", () => {
    expect(isProductionRestoreMode(productionEnv)).toBe(true);
    expect(isProductionRestoreMode({ APP_ENV: "development", NODE_ENV: "test" })).toBe(false);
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
    const args = parseRestoreDrillArgs(["--allow-plaintext-backup", "--backup-file=work/plain.dump"], {
      APP_ENV: "development",
      NODE_ENV: "test"
    });

    expect(args.requireEncryptedBackup).toBe(false);
    expect(() =>
      assertRestoreDrillSafety(args, { APP_ENV: "development", NODE_ENV: "test" })
    ).not.toThrow();
  });
});
