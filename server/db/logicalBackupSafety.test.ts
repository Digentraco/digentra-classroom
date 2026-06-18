import { describe, expect, it } from "vitest";
import {
  assertLogicalBackupArtifactSafety,
  isProductionBackupMode,
  logicalBackupDatabaseSummary,
  logicalBackupEvidencePath,
  parseBackupArgs,
  redactLogicalBackupText
} from "../../scripts/db/create-logical-backup.mjs";

const productionEnv: NodeJS.ProcessEnv = {
  APP_ENV: "production",
  DATABASE_BACKUP_DRIVER: "pg_dump",
  NODE_ENV: "production"
};

const developmentEnv: NodeJS.ProcessEnv = {
  APP_ENV: "development",
  NODE_ENV: "test"
};

describe("logical backup safety", () => {
  it("detects production backup mode from server runtime env", () => {
    expect(isProductionBackupMode(productionEnv)).toBe(true);
    expect(isProductionBackupMode(developmentEnv)).toBe(false);
  });

  it("forbids plaintext and external artifact paths in production backup mode", () => {
    const plaintextArgs = parseBackupArgs(["--keep-plaintext"], productionEnv);
    const externalArgs = parseBackupArgs(["--output-dir=/Users/operator/private/backups"], productionEnv);

    expect(plaintextArgs.requireEncryption).toBe(true);
    expect(() => assertLogicalBackupArtifactSafety(plaintextArgs, productionEnv)).toThrow(
      "--keep-plaintext is not allowed in production backup mode."
    );
    expect(() => assertLogicalBackupArtifactSafety(externalArgs, productionEnv)).toThrow(
      "Production or encrypted logical backups must write artifacts under managed database backup directories."
    );
  });

  it("keeps encrypted backup artifacts under managed backup directories outside production", () => {
    const externalEncryptedArgs = parseBackupArgs(
      ["--require-encryption", "--output-dir=/Users/operator/private/backups"],
      developmentEnv
    );
    const managedEncryptedArgs = parseBackupArgs(
      ["--require-encryption", "--output-dir=work/database-backups/releases"],
      developmentEnv
    );
    const restoreDrillEncryptedArgs = parseBackupArgs(
      ["--require-encryption", "--output-dir=work/database-restore-drills/backups"],
      developmentEnv
    );

    expect(() =>
      assertLogicalBackupArtifactSafety(externalEncryptedArgs, developmentEnv)
    ).toThrow(
      "Production or encrypted logical backups must write artifacts under managed database backup directories."
    );
    expect(() =>
      assertLogicalBackupArtifactSafety(managedEncryptedArgs, developmentEnv)
    ).not.toThrow();
    expect(() =>
      assertLogicalBackupArtifactSafety(restoreDrillEncryptedArgs, developmentEnv)
    ).not.toThrow();
  });

  it("redacts backup URLs, credentials, and absolute paths before manifest persistence", () => {
    const standaloneCredentialUrl =
      "postgresql://backup:" + "token" + "@db.internal.example:5432/digentra_classroom";
    const redacted = redactLogicalBackupText(
      "DATABASE_BACKUP_URL=postgres://backup:secret@db.internal.example:5432/digentra_classroom " +
        "DATABASE_BACKUP_ENCRYPTION_KEY=super-secret " +
        "/Users/operator/private/prod.dump " +
        standaloneCredentialUrl
    );

    expect(redacted).toContain("DATABASE_BACKUP_URL=[redacted]");
    expect(redacted).toContain("DATABASE_BACKUP_ENCRYPTION_KEY=[redacted]");
    expect(redacted).not.toContain("backup:secret");
    expect(redacted).not.toContain("db.internal.example");
    expect(redacted).not.toContain("/Users/operator");
    expect(redacted).not.toContain("backup:token");
  });

  it("keeps backup evidence paths workspace-relative or external-basename only", () => {
    expect(logicalBackupEvidencePath("work/database-backups/latest.manifest.json")).toBe(
      "work/database-backups/latest.manifest.json"
    );
    expect(logicalBackupEvidencePath("/Users/operator/private/prod.dump")).toBe(
      "external/prod.dump"
    );
  });

  it("redacts logical backup database summaries before manifest persistence", () => {
    const summary = logicalBackupDatabaseSummary(
      "postgres://backup:secret@db.internal.example:5432/digentra_classroom"
    );

    expect(summary).toEqual({
      database: "[redacted]",
      host: "[redacted]",
      port: "[redacted]",
      username: "[redacted]"
    });
    expect(JSON.stringify(summary)).not.toContain("digentra_classroom");
    expect(JSON.stringify(summary)).not.toContain("db.internal.example");
    expect(JSON.stringify(summary)).not.toContain("5432");
  });
});
