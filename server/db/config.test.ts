import { describe, expect, it } from "vitest";
import {
  loadDatabaseBackupConfig,
  loadDatabaseMigrationConfig,
  loadDatabaseRoleDrillConfig,
  loadDatabaseRuntimeConfig,
  type DatabaseRuntimeConfigEnv
} from "./config";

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

function env(overrides: DatabaseRuntimeConfigEnv = {}): NodeJS.ProcessEnv & DatabaseRuntimeConfigEnv {
  return {
    DATABASE_URL: "postgres://digentra_app:secret@db.example:5432/digentra_classroom",
    DATABASE_BACKUP_URL:
      "postgres://digentra_backup:secret@db.example:5432/digentra_classroom",
    DATABASE_MIGRATION_URL:
      "postgres://digentra_migrator:secret@db.example:5432/digentra_classroom",
    DATABASE_PRODUCT_DATABASE_NAME: "digentra_classroom",
    DATABASE_ROLE_DRILL_URL:
      "postgres://digentra_role_drill:secret@db.example:5432/digentra_classroom",
    DATABASE_SSL: "true",
    DATABASE_SSL_CA_CERT: validTestCaCertificate,
    DATABASE_SSL_REJECT_UNAUTHORIZED: "true",
    DB_BACKUP_ROLE: "digentra_backup",
    DB_MIGRATION_ROLE: "digentra_migrator",
    DB_OWNER_ROLE: "digentra_owner",
    DB_RESTORE_ROLE: "digentra_restore",
    DB_RUNTIME_ROLE: "digentra_app",
    ...overrides
  } as NodeJS.ProcessEnv & DatabaseRuntimeConfigEnv;
}

describe("database runtime configuration role isolation", () => {
  it("accepts distinct runtime, migration, backup, restore, and owner roles", () => {
    expect(loadDatabaseRuntimeConfig(env()).databaseUrl).toContain("digentra_app");
    expect(loadDatabaseBackupConfig(env()).databaseUrl).toContain("digentra_backup");
    expect(loadDatabaseMigrationConfig(env()).databaseUrl).toContain("digentra_migrator");
    expect(loadDatabaseRoleDrillConfig(env()).databaseUrl).toContain("digentra_role_drill");
  });

  it("loads a trusted PostgreSQL CA certificate without disabling verification", () => {
    const config = loadDatabaseRuntimeConfig(
      env({
        DATABASE_SSL: "true",
        DATABASE_SSL_CA_CERT: validTestCaCertificate.replace(/\n/g, "\\n")
      })
    );

    expect(config.ssl).toEqual({
      ca: validTestCaCertificate,
      rejectUnauthorized: true
    });
  });

  it("fails closed when remote PostgreSQL TLS is not enabled", () => {
    expect(() =>
      loadDatabaseRuntimeConfig(
        env({
          DATABASE_SSL: undefined
        })
      )
    ).toThrow(/Remote PostgreSQL connections must enable DATABASE_SSL/);
  });

  it("fails closed when remote PostgreSQL certificate verification is disabled", () => {
    expect(() =>
      loadDatabaseRuntimeConfig(
        env({
          DATABASE_SSL_REJECT_UNAUTHORIZED: "false"
        })
      )
    ).toThrow(/Remote PostgreSQL connections cannot set DATABASE_SSL_REJECT_UNAUTHORIZED=false/);
  });

  it("fails closed when remote PostgreSQL has TLS without a trusted CA certificate", () => {
    expect(() =>
      loadDatabaseRuntimeConfig(
        env({
          DATABASE_CA_CERT: undefined,
          DATABASE_SSL_CA_CERT: undefined
        })
      )
    ).toThrow(/Remote PostgreSQL connections require DATABASE_CA_CERT or DATABASE_SSL_CA_CERT/);
  });

  it("keeps local PostgreSQL development exempt from remote TLS CA requirements", () => {
    const config = loadDatabaseRuntimeConfig(
      env({
        DATABASE_CA_CERT: undefined,
        DATABASE_SSL: undefined,
        DATABASE_SSL_CA_CERT: undefined,
        DATABASE_SSL_REJECT_UNAUTHORIZED: undefined,
        DATABASE_URL: "postgres://digentra_app:secret@127.0.0.1:5432/digentra_classroom"
      })
    );

    expect(config.ssl).toBe(false);
  });

  it("rejects malformed PostgreSQL CA certificate material", () => {
    expect(() =>
      loadDatabaseRuntimeConfig(
        env({
          DATABASE_SSL: "true",
          DATABASE_SSL_CA_CERT: "Certificate\\n-----BEGIN CERTIFICATE-----\\nbroken\\n-----END CERTIFICATE-----"
        })
      )
    ).toThrow(/DATABASE_SSL_CA_CERT contains an invalid PEM certificate/);
  });

  it("rejects DATABASE_URL when it authenticates as the backup role", () => {
    expect(() =>
      loadDatabaseRuntimeConfig(
        env({
          DATABASE_URL: "postgres://digentra_backup:secret@db.example:5432/digentra_classroom"
        })
      )
    ).toThrow(/DATABASE_URL must authenticate as digentra_app|backup role digentra_backup/);
  });

  it("rejects migration connections that reuse the runtime role", () => {
    expect(() =>
      loadDatabaseMigrationConfig(
        env({
          DATABASE_MIGRATION_URL:
            "postgres://digentra_app:secret@db.example:5432/digentra_classroom"
        })
      )
    ).toThrow(/DATABASE_MIGRATION_URL must authenticate as digentra_migrator|runtime role digentra_app/);
  });

  it("rejects backup connections that reuse the runtime role", () => {
    expect(() =>
      loadDatabaseBackupConfig(
        env({
          DATABASE_BACKUP_URL:
            "postgres://digentra_app:secret@db.example:5432/digentra_classroom"
        })
      )
    ).toThrow(/DATABASE_BACKUP_URL must authenticate as digentra_backup|runtime role digentra_app/);
  });

  it("rejects role drill connections that reuse a managed application role", () => {
    expect(() =>
      loadDatabaseRoleDrillConfig(
        env({
          DATABASE_ROLE_DRILL_URL:
            "postgres://digentra_backup:secret@db.example:5432/digentra_classroom"
        })
      )
    ).toThrow(/role drill cannot authenticate as backup role digentra_backup/);
  });

  it("rejects duplicate DB role variables", () => {
    expect(() =>
      loadDatabaseRuntimeConfig(
        env({
          DB_BACKUP_ROLE: "digentra_app"
        })
      )
    ).toThrow(/DB role variables must be distinct/);
  });

  it("rejects a Digentra product database when Classroom requires its own logical database", () => {
    expect(() =>
      loadDatabaseRuntimeConfig(
        env({
          DATABASE_URL: "postgres://digentra_app:secret@db.example:5432/digentra"
        })
      )
    ).toThrow(
      /DATABASE_URL must target digentra_classroom; Digentra Classroom cannot share a logical database with another Digentra product/
    );
  });
});
