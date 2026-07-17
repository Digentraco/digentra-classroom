import { describe, expect, it } from "vitest";
import { buildLocalPostgresEnv } from "../../scripts/dev/run-with-local-postgres-env.mjs";

describe("local PostgreSQL env wrapper", () => {
  it("materializes process-only role passwords for documented local bootstrap commands", () => {
    const env = buildLocalPostgresEnv({
      DATABASE_BACKUP_ENCRYPTION_KEY: "",
      DATABASE_BACKUP_URL: "postgres://digentra_backup@127.0.0.1:5432/digentra_classroom",
      DATABASE_MIGRATION_URL:
        "postgres://digentra_migrator@127.0.0.1:5432/digentra_classroom",
      DATABASE_RESTORE_URL: "postgres://digentra_restore@127.0.0.1:5432/postgres",
      DATABASE_ROLE_DRILL_URL: "postgres://digentra@127.0.0.1:5432/digentra_classroom",
      DATABASE_URL: "postgres://digentra_app@127.0.0.1:5432/digentra_classroom",
      LOCAL_POSTGRES_ADMIN_PASSWORD: "",
      LOCAL_POSTGRES_ADMIN_URL: "postgres://digentra@127.0.0.1:5432/digentra_classroom",
      LOCAL_POSTGRES_APP_PASSWORD: "",
      LOCAL_POSTGRES_BACKUP_PASSWORD: "",
      LOCAL_POSTGRES_MIGRATOR_PASSWORD: "",
      LOCAL_POSTGRES_RESTORE_PASSWORD: ""
    });

    expect(env.LOCAL_POSTGRES_ADMIN_PASSWORD).toBe("digentra");
    expect(env.LOCAL_POSTGRES_APP_PASSWORD).toBe("digentra_app_local_password");
    expect(env.LOCAL_POSTGRES_BACKUP_PASSWORD).toBe("digentra_backup_local_password");
    expect(env.LOCAL_POSTGRES_MIGRATOR_PASSWORD).toBe("digentra_migrator_local_password");
    expect(env.LOCAL_POSTGRES_RESTORE_PASSWORD).toBe("digentra_restore_local_password");
    expect(new URL(env.DATABASE_URL).password).toBe(env.LOCAL_POSTGRES_APP_PASSWORD);
    expect(new URL(env.DATABASE_MIGRATION_URL).password).toBe(
      env.LOCAL_POSTGRES_MIGRATOR_PASSWORD
    );
    expect(new URL(env.DATABASE_BACKUP_URL).password).toBe(
      env.LOCAL_POSTGRES_BACKUP_PASSWORD
    );
    expect(new URL(env.DATABASE_RESTORE_URL).password).toBe(
      env.LOCAL_POSTGRES_RESTORE_PASSWORD
    );
    expect(new URL(env.DATABASE_RESTORE_ADMIN_URL).password).toBe(
      env.LOCAL_POSTGRES_ADMIN_PASSWORD
    );
    expect(new URL(env.DATABASE_ROLE_DRILL_URL).password).toBe(
      env.LOCAL_POSTGRES_ADMIN_PASSWORD
    );
    expect(new URL(env.LOCAL_POSTGRES_ADMIN_URL).password).toBe(
      env.LOCAL_POSTGRES_ADMIN_PASSWORD
    );
    expect(env.DATABASE_BACKUP_ENCRYPTION_KEY).toBe(
      "local-dev-runtime-backup-encryption-key"
    );
  });

  it("ignores blank runtime overrides while preserving non-empty runtime overrides", () => {
    const env = buildLocalPostgresEnv(
      {
        DATABASE_BACKUP_ENCRYPTION_KEY: "",
        DATABASE_BACKUP_URL: "postgres://digentra_backup@127.0.0.1:5432/digentra_classroom",
        DATABASE_MIGRATION_URL:
          "postgres://digentra_migrator@127.0.0.1:5432/digentra_classroom",
        DATABASE_RESTORE_URL: "postgres://digentra_restore@127.0.0.1:5432/postgres",
        DATABASE_ROLE_DRILL_URL: "postgres://digentra@127.0.0.1:5432/digentra_classroom",
        DATABASE_URL: "postgres://digentra_app@127.0.0.1:5432/digentra_classroom",
        LOCAL_POSTGRES_ADMIN_PASSWORD: "",
        LOCAL_POSTGRES_ADMIN_URL: "postgres://digentra@127.0.0.1:5432/digentra_classroom",
        LOCAL_POSTGRES_APP_PASSWORD: "",
        LOCAL_POSTGRES_BACKUP_PASSWORD: "",
        LOCAL_POSTGRES_MIGRATOR_PASSWORD: "",
        LOCAL_POSTGRES_RESTORE_PASSWORD: ""
      },
      {
        DATABASE_BACKUP_URL: "",
        DATABASE_MIGRATION_URL: "",
        DATABASE_RESTORE_URL: "",
        DATABASE_ROLE_DRILL_URL: "",
        DATABASE_URL: "postgres://runtime_app@127.0.0.1:5432/digentra_classroom",
        LOCAL_POSTGRES_ADMIN_URL: ""
      }
    );

    expect(new URL(env.DATABASE_URL).username).toBe("runtime_app");
    expect(new URL(env.DATABASE_MIGRATION_URL).username).toBe("digentra_migrator");
    expect(new URL(env.DATABASE_BACKUP_URL).username).toBe("digentra_backup");
    expect(new URL(env.DATABASE_RESTORE_URL).username).toBe("digentra_restore");
    expect(new URL(env.DATABASE_RESTORE_ADMIN_URL).username).toBe("digentra");
    expect(new URL(env.DATABASE_ROLE_DRILL_URL).username).toBe("digentra");
    expect(new URL(env.LOCAL_POSTGRES_ADMIN_URL).username).toBe("digentra");
  });

  it("forces an isolated local profile and drops ambient production evidence authority", () => {
    const env = buildLocalPostgresEnv(
      {
        DATABASE_BACKUP_URL: "postgres://digentra_backup@127.0.0.1:5432/digentra_classroom",
        DATABASE_MIGRATION_URL:
          "postgres://digentra_migrator@127.0.0.1:5432/digentra_classroom",
        DATABASE_RESTORE_URL: "postgres://digentra_restore@127.0.0.1:5432/postgres",
        DATABASE_ROLE_DRILL_URL: "postgres://digentra@127.0.0.1:5432/digentra_classroom",
        DATABASE_URL: "postgres://digentra_app@127.0.0.1:5432/digentra_classroom",
        LOCAL_POSTGRES_ADMIN_URL: "postgres://digentra@127.0.0.1:5432/digentra_classroom"
      },
      {
        APP_ENV: "production",
        CLOUDFLARE_ACCOUNT_ID: "production-account",
        CLOUDFLARE_API_TOKEN: "production-token",
        CLOUDFLARE_APPROVAL_EVIDENCE_PATH: "/tmp/production-approval.json",
        CLOUDFLARE_ENV: "production",
        DEPLOYMENT_TARGET: "cloudflare-production",
        ENTERPRISE_SIGNED_ARTIFACT_EVIDENCE_PATH: "/tmp/production-artifact.json",
        ENTERPRISE_SSO_LIVE_EVIDENCE_JWT: "production-live-jwt",
        ENTERPRISE_SSO_LIVE_EVIDENCE_TENANT_ID: "tenant_production",
        IS_ENTERPRISE_PRODUCTION_BUILD: "true",
        MOBILE_RELEASE_CHANNEL: "production",
        MOBILE_STORE_RELEASE_EVIDENCE_PATH: "/tmp/production-store.json",
        REQUIRE_CLOUDFLARE_WAF_RATE_LIMITS: "true",
        REQUIRE_ENTERPRISE_SSO_LIVE_EVIDENCE: "true",
        REQUIRE_MOBILE_STORE_RELEASE_EVIDENCE: "true"
      }
    );

    expect(env).toMatchObject({
      APP_ENV: "development",
      CLOUDFLARE_ENV: "local",
      DEPLOYMENT_TARGET: "local",
      IS_ENTERPRISE_PRODUCTION_BUILD: "false",
      MOBILE_RELEASE_CHANNEL: "development",
      REQUIRE_CLOUDFLARE_WAF_RATE_LIMITS: "false",
      REQUIRE_ENTERPRISE_SSO_LIVE_EVIDENCE: "false",
      REQUIRE_MOBILE_STORE_RELEASE_EVIDENCE: "false"
    });
    expect(env.CLOUDFLARE_ACCOUNT_ID).toBeUndefined();
    expect(env.CLOUDFLARE_API_TOKEN).toBeUndefined();
    expect(env.CLOUDFLARE_APPROVAL_EVIDENCE_PATH).toBeUndefined();
    expect(env.ENTERPRISE_SIGNED_ARTIFACT_EVIDENCE_PATH).toBeUndefined();
    expect(env.ENTERPRISE_SSO_LIVE_EVIDENCE_JWT).toBeUndefined();
    expect(env.ENTERPRISE_SSO_LIVE_EVIDENCE_TENANT_ID).toBeUndefined();
    expect(env.MOBILE_STORE_RELEASE_EVIDENCE_PATH).toBeUndefined();
  });
});
