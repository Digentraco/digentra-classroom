import { describe, expect, it } from "vitest";
import {
  assertRestoreDrillSafety,
  buildMigrationChecksumParityEvidence,
  buildRestoreTimingEvidence,
  isProductionRestoreMode,
  parseRestoreDrillArgs,
  parseRestoreDrillSslConfig,
  pgRestoreInvocation,
  pgRestoreListInvocation,
  redactRestoreDrillText,
  restoreDatabaseProvisioningSql,
  restoreEvidenceReadConnection,
  resolveRestoreDrillConnectionUrls,
  selectTenantSampleForAppSmoke,
  restoreDrillDatabaseSummary,
  restoreDrillEvidencePath,
  validateEvidence
} from "../../scripts/db/run-logical-restore-drill.mjs";

const validTestCaCertificate = [
  "-----BEGIN CERTIFICATE-----",
  "MIIDFzCCAf+gAwIBAgIUB+idC+9JSkegAltofhXf15AqRqEwDQYJKoZIhvcNAQEL",
  "BQAwGzEZMBcGA1UEAwwQRGlnZW50cmEgVGVzdCBDQTAeFw0yNjA2MjkwOTU2NTVa",
  "Fw0zNjA2MjYwOTU2NTVaMBsxGTAXBgNVBAMMEERpZ2VudHJhIFRlc3QgQ0EwggEi",
  "MA0GCSqGSIb3DQEBAQUAA4IBDwAwggEKAoIBAQCmu9V8Sk5Wl7Hz28ZZ8F4TfQMI",
  "jc4exqtUyDZaZ9YKpsoy0Sbckai9Eu1s/PW8a1E7pi+w/7b/uDZi5+vUy1mpx+7j",
  "Gp/QTLLKbGdh+gFD/6qXLnkpenG7GnrLgTdtOX6zm36r6HkjxBcvknbwH5xzEJl2",
  "WhiKMQWanYZi0UJT+BOSNaKCLNQ6vsetXX/oYhiVCFBQlO0CxDuCy5X6XrGz7RFi",
  "JdVngejWDHY3nE0/F546uNyaYszwFrUb+S/TAOOZ2CbLjbY1cFJNTvvrVty3Epcn",
  "bIenT4wUpSOj8yTJN1HXhKKGj47w5g6XmAaxWH7eQRLnPNmwdGuMmHJsMmrxAgMB",
  "AAGjUzBRMB0GA1UdDgQWBBRwEaF2eB0Kjq5JnVzGdIbil/hfejAfBgNVHSMEGDAW",
  "gBRwEaF2eB0Kjq5JnVzGdIbil/hfejAPBgNVHRMBAf8EBTADAQH/MA0GCSqGSIb3",
  "DQEBCwUAA4IBAQCHOWI4YQfjcWfGn0dq43udGjPD9G+O1T/YekcrmPu1gp5FsTJd",
  "waraTcVKB7JHngLe90e3DSZzO+b5DZjX1NxM5y5jsG10k8EWog/rk8zfDOFTtCBY",
  "CoNXOVcG+MxNJSpakyefDFyuHn+qLJqpok+bC6GxIOd73icUyKVF4I7bGI9w2Smn",
  "YMrD24wsK+YZMRak0lsjVcCusgl1ODyl7dLVOScidM3x4XGuj6iU9aDj679DOUTw",
  "VVynj4asRCyn4kdm1k6dgPnHYVc0/As4xZfZNVommBePfCt0BLrkJKZz+fOHNlck",
  "7GoSFkZx6SBkPQuQsiPmfvBJJbbsoHt6/Qlj",
  "-----END CERTIFICATE-----"
].join("\n");

const productionEnv: NodeJS.ProcessEnv = {
  APP_ENV: "production",
  DATABASE_SSL: "true",
  DATABASE_SSL_CA_CERT: validTestCaCertificate,
  DATABASE_SSL_REJECT_UNAUTHORIZED: "true",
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

  it("requires verified TLS for remote production restore drill PostgreSQL connections", () => {
    expect(parseRestoreDrillSslConfig(productionEnv.DATABASE_RESTORE_URL!, productionEnv)).toEqual({
      ca: validTestCaCertificate,
      rejectUnauthorized: true
    });
    expect(() =>
      parseRestoreDrillSslConfig(productionEnv.DATABASE_RESTORE_URL!, {
        ...productionEnv,
        DATABASE_SSL: undefined
      })
    ).toThrow(/Remote PostgreSQL restore drill connections must enable DATABASE_SSL/);
    expect(() =>
      parseRestoreDrillSslConfig(productionEnv.DATABASE_RESTORE_URL!, {
        ...productionEnv,
        DATABASE_SSL_REJECT_UNAUTHORIZED: "false"
      })
    ).toThrow(/DATABASE_SSL_REJECT_UNAUTHORIZED=false/);
    expect(() =>
      parseRestoreDrillSslConfig(productionEnv.DATABASE_RESTORE_URL!, {
        ...productionEnv,
        DATABASE_SSL_CA_CERT: undefined
      })
    ).toThrow(/DATABASE_CA_CERT or DATABASE_SSL_CA_CERT/);
  });

  it("keeps local restore drill development exempt from remote TLS CA requirements", () => {
    expect(
      parseRestoreDrillSslConfig("postgres://digentra_restore:secret@localhost:5432/postgres", {
        APP_ENV: "development",
        DATABASE_SSL: undefined,
        DATABASE_SSL_CA_CERT: undefined,
        NODE_ENV: "test"
      })
    ).toBe(false);
  });

  it("provisions disposable restore databases without making the restore role a database creator", () => {
    const plan = restoreDatabaseProvisioningSql(
      "digentra_restore_drill_test_12345678",
      "digentra_restore"
    );

    expect(plan.createDatabase).toBe('CREATE DATABASE "digentra_restore_drill_test_12345678"');
    expect(plan.createDatabase).not.toContain("OWNER");
    expect(plan.revokePublicDatabaseAccess).toBe(
      'REVOKE ALL ON DATABASE "digentra_restore_drill_test_12345678" FROM PUBLIC'
    );
    expect(plan.grantRestoreDatabaseAccess).toBe(
      'GRANT CONNECT, TEMPORARY, CREATE ON DATABASE "digentra_restore_drill_test_12345678" TO "digentra_restore"'
    );
    expect(plan.targetSchemaStatements).toEqual([
      "REVOKE CREATE ON SCHEMA public FROM PUBLIC",
      "REVOKE USAGE ON SCHEMA public FROM PUBLIC",
      'GRANT USAGE, CREATE ON SCHEMA public TO "digentra_restore"'
    ]);
  });

  it("scopes backup evidence reads to the disposable restore database", () => {
    const plan = restoreDatabaseProvisioningSql(
      "digentra_restore_drill_test_12345678",
      "digentra_restore",
      "digentra_backup"
    );
    const read = restoreEvidenceReadConnection("digentra_restore_drill_test_12345678", {
      APP_ENV: "production",
      DATABASE_BACKUP_URL: "postgres://digentra_backup:secret@db.example:5432/digentra_classroom",
      NODE_ENV: "production"
    });

    expect(plan.grantEvidenceDatabaseAccess).toBe(
      'GRANT CONNECT ON DATABASE "digentra_restore_drill_test_12345678" TO "digentra_backup"'
    );
    expect(plan.targetSchemaStatements).toContain(
      'GRANT USAGE ON SCHEMA public TO "digentra_backup"'
    );
    expect(read).toEqual({
      readRole: "digentra_backup",
      readUrl: "postgres://digentra_backup:secret@db.example:5432/digentra_restore_drill_test_12345678"
    });
  });

  it("requires backup-role evidence reads in production restore drills", () => {
    expect(() =>
      restoreEvidenceReadConnection("digentra_restore_drill_test_12345678", productionEnv)
    ).toThrow("DATABASE_BACKUP_URL is required for production restore drill evidence reads.");
  });

  it("uses a tenant sample with users for restored app smoke checks", () => {
    const emptyTenant = { tenantIdSha256: `sha256:${"a".repeat(64)}`, userCount: 0 };
    const populatedTenant = { tenantIdSha256: `sha256:${"b".repeat(64)}`, userCount: 3 };

    expect(
      selectTenantSampleForAppSmoke({
        samples: [emptyTenant, populatedTenant]
      })
    ).toBe(populatedTenant);
    expect(
      selectTenantSampleForAppSmoke({
        samples: [emptyTenant]
      })
    ).toBe(emptyTenant);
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

  it("passes local pg_restore dump files as explicit arguments instead of stdin", () => {
    const dumpPath = "/tmp/digentra.restore.dump";
    const targetUrl = "postgres://restore:secret@db.internal.example:5432/restore_drill";
    const toc = pgRestoreListInvocation("pg_restore", dumpPath);
    const restore = pgRestoreInvocation("pg_restore", dumpPath, targetUrl);

    expect(toc).toEqual({
      args: ["--list", dumpPath],
      command: "pg_restore",
      options: {}
    });
    expect(restore.command).toBe("pg_restore");
    expect(restore.args).toEqual([
      "--dbname",
      targetUrl,
      "--no-owner",
      "--no-privileges",
      "--single-transaction",
      "--exit-on-error",
      "--verbose",
      dumpPath
    ]);
    expect(restore.options).toEqual({});
  });

  it("keeps Docker restore drills streaming backups through stdin", () => {
    const dumpPath = "/tmp/digentra.restore.dump";
    const targetUrl = "postgres://restore:secret@db.internal.example:5432/restore_drill";
    const toc = pgRestoreListInvocation("docker", dumpPath);
    const restore = pgRestoreInvocation("docker", dumpPath, targetUrl);

    expect(toc).toEqual({
      args: ["compose", "exec", "-T", "postgres", "pg_restore", "--list"],
      command: "docker",
      options: { inputPath: dumpPath }
    });
    expect(restore.command).toBe("docker");
    expect(restore.args).toEqual([
      "compose",
      "exec",
      "-T",
      "postgres",
      "pg_restore",
      "--dbname",
      targetUrl,
      "--no-owner",
      "--no-privileges",
      "--single-transaction",
      "--exit-on-error",
      "--verbose"
    ]);
    expect(restore.options).toEqual({ inputPath: dumpPath });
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
