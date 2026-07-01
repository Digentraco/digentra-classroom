import { describe, expect, it } from "vitest";
import {
  analyzeDatabaseCredentialIsolationEvidence,
  buildDatabaseCredentialIsolationEvidenceTemplate,
  databaseCredentialIsolationEvidenceSchema
} from "../../scripts/verify/enterprise-database-credential-isolation-evidence-contract.mjs";
import {
  buildDatabaseCredentialIsolationEvidence,
  type DatabaseCredentialIsolationEvidenceQueryClient
} from "../../scripts/db/buildDatabaseCredentialIsolationEvidence";

const now = "2026-06-21T14:00:00.000Z";

const env = {
  DATABASE_BACKUP_URL:
    "postgres://digentra_backup:secret@db.example:5432/digentra_classroom",
  DATABASE_MIGRATION_URL:
    "postgres://digentra_migrator:secret@db.example:5432/digentra_classroom",
  DATABASE_RESTORE_URL:
    "postgres://digentra_restore:secret@db.example:5432/postgres",
  DATABASE_RESTORE_ADMIN_URL:
    "postgres://digentra_restore_admin:secret@db.example:5432/postgres",
  DATABASE_ROLE_DRILL_URL:
    "postgres://digentra_role_drill:secret@db.example:5432/digentra_classroom",
  DATABASE_URL: "postgres://digentra_app:secret@db.example:5432/digentra_classroom",
  DB_BACKUP_ROLE: "digentra_backup",
  DB_MIGRATION_ROLE: "digentra_migrator",
  DB_OWNER_ROLE: "digentra_owner",
  DB_RESTORE_ROLE: "digentra_restore",
  DB_RUNTIME_ROLE: "digentra_app"
};

function validEvidence(overrides: Record<string, unknown> = {}) {
  return {
    assertions: [
      "managed-database-urls-bind-expected-roles",
      "managed-database-roles-are-distinct",
      "managed-database-roles-cannot-bypass-rls",
      "owner-role-is-nologin",
      "migration-role-has-owner-membership",
      "backup-role-is-select-only",
      "backup-role-has-full-export-rls-policy",
      "restore-admin-credential-is-not-managed-role",
      "restore-role-is-nocreatedb",
      "role-drill-credential-is-not-managed-role"
    ].map((name) => ({
      name,
      querySha256: `sha256:${Buffer.from(name).toString("hex").padEnd(64, "0").slice(0, 64)}`,
      status: "passed"
    })),
    capturedAt: "2026-06-21T13:30:00.000Z",
    connectionBindings: {
      backup: "digentra_backup",
      migration: "digentra_migrator",
      restore: "digentra_restore",
      restoreAdmin: "digentra_restore_admin",
      roleDrill: "digentra_role_drill",
      runtime: "digentra_app"
    },
    environment: "cloudflare-production",
    grantSummary: {
      applicationTableCount: 24,
      backupSelectPolicyCount: 24,
      backupWriteGrantViolations: 0,
      missingBackupSelectPolicyCount: 0,
      runtimeWriteGrantCount: 24
    },
    membershipSummary: {
      migrationHasOwnerMembership: true
    },
    reviewedBy: "Database Owner",
    reviewTicket: "CHG-2026-06-21",
    roleSummary: {
      backup: {
        canBypassRls: false,
        canCreateDb: false,
        canCreateRole: false,
        canLogin: true,
        inheritsPrivileges: false,
        isSuperuser: false
      },
      migration: {
        canBypassRls: false,
        canCreateDb: false,
        canCreateRole: false,
        canLogin: true,
        inheritsPrivileges: false,
        isSuperuser: false
      },
      owner: {
        canBypassRls: false,
        canCreateDb: false,
        canCreateRole: false,
        canLogin: false,
        inheritsPrivileges: false,
        isSuperuser: false
      },
      restore: {
        canBypassRls: false,
        canCreateDb: false,
        canCreateRole: false,
        canLogin: true,
        inheritsPrivileges: false,
        isSuperuser: false
      },
      runtime: {
        canBypassRls: false,
        canCreateDb: false,
        canCreateRole: false,
        canLogin: true,
        inheritsPrivileges: false,
        isSuperuser: false
      }
    },
    schema: databaseCredentialIsolationEvidenceSchema,
    ...overrides
  };
}

function createCredentialIsolationClient(overrides: Record<string, unknown> = {}) {
  const queries: string[] = [];
  const roleRows = [
    {
      rolbypassrls: false,
      rolcanlogin: true,
      rolcreatedb: false,
      rolcreaterole: false,
      rolinherit: false,
      rolname: "digentra_app",
      rolsuper: false
    },
    {
      rolbypassrls: false,
      rolcanlogin: true,
      rolcreatedb: false,
      rolcreaterole: false,
      rolinherit: false,
      rolname: "digentra_migrator",
      rolsuper: false
    },
    {
      rolbypassrls: false,
      rolcanlogin: false,
      rolcreatedb: false,
      rolcreaterole: false,
      rolinherit: false,
      rolname: "digentra_owner",
      rolsuper: false
    },
    {
      rolbypassrls: false,
      rolcanlogin: true,
      rolcreatedb: false,
      rolcreaterole: false,
      rolinherit: false,
      rolname: "digentra_backup",
      rolsuper: false
    },
    {
      rolbypassrls: false,
      rolcanlogin: true,
      rolcreatedb: false,
      rolcreaterole: false,
      rolinherit: false,
      rolname: "digentra_restore",
      rolsuper: false
    }
  ].map((row) => (row.rolname === overrides.rolname ? { ...row, ...overrides } : row));
  const client: DatabaseCredentialIsolationEvidenceQueryClient = {
    async query<T = Record<string, unknown>>(text: string, values?: unknown[]) {
      queries.push(`${text} ${JSON.stringify(values ?? [])}`);

      if (text.includes("current_user")) {
        return {
          rows: [
            {
              currentUser: "digentra_role_drill"
            }
          ] as T[]
        };
      }

      if (text.includes("FROM pg_roles") && text.includes("rolname = ANY")) {
        return {
          rows: roleRows as T[]
        };
      }

      if (text.includes("pg_has_role")) {
        return {
          rows: [
            {
              hasMembership: true
            }
          ] as T[]
        };
      }

      if (text.includes("application_table_count")) {
        return {
          rows: [
            {
              applicationTableCount: 24,
              backupSelectPolicyCount: 24,
              backupWriteGrantViolations: 0,
              missingBackupSelectPolicyCount: 0,
              runtimeWriteGrantCount: 24
            }
          ] as T[]
        };
      }

      throw new Error(`Unexpected query: ${text}`);
    }
  };

  return { client, queries };
}

describe("enterprise database credential isolation live evidence", () => {
  it("accepts sanitized production credential isolation evidence", () => {
    const analysis = analyzeDatabaseCredentialIsolationEvidence(validEvidence(), { now });

    expect(analysis.ok).toBe(true);
    expect(analysis.summary.failed).toBe(0);
  });

  it("builds a secret-free operator template that cannot satisfy live evidence", () => {
    const template = buildDatabaseCredentialIsolationEvidenceTemplate({
      capturedAt: "2026-06-21T13:30:00.000Z"
    });
    const analysis = analyzeDatabaseCredentialIsolationEvidence(template, { now });

    expect(template).toMatchObject({
      schema: databaseCredentialIsolationEvidenceSchema,
      templateOnly: true
    });
    expect(analysis.ok).toBe(false);
    expect(analysis.results).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          details: expect.objectContaining({
            issue: "database-credential-isolation-template-cannot-satisfy-release-gate"
          }),
          name: "evidence-not-template",
          status: "failed"
        })
      ])
    );
    expect(
      analysis.results.find((result) => result.name === "evidence-secret-hygiene")
    ).toMatchObject({
      status: "passed"
    });
  });

  it("rejects backup-role bypass drift and raw connection material", () => {
    const analysis = analyzeDatabaseCredentialIsolationEvidence(
      validEvidence({
        DATABASE_BACKUP_URL:
          "postgres://digentra_backup:secret@db.example:5432/digentra_classroom",
        roleSummary: {
          ...(validEvidence().roleSummary as Record<string, unknown>),
          backup: {
            ...(validEvidence().roleSummary as Record<string, Record<string, unknown>>).backup,
            canBypassRls: true
          }
        }
      }),
      { now }
    );

    expect(analysis.ok).toBe(false);
    expect(analysis.results).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          name: "managed-role-privilege-boundary",
          status: "failed"
        }),
        expect.objectContaining({
          name: "evidence-secret-hygiene",
          status: "failed"
        })
      ])
    );
  });

  it("builds secret-free evidence from production role and grant aggregate queries", async () => {
    const { client, queries } = createCredentialIsolationClient();

    const evidence = await buildDatabaseCredentialIsolationEvidence(client, {
      capturedAt: now,
      env,
      environment: "cloudflare-production",
      reviewedBy: "Database Owner",
      reviewTicket: "CHG-2026-06-21"
    });

    expect(evidence.connectionBindings).toMatchObject({
      backup: "digentra_backup",
      roleDrill: "digentra_role_drill",
      restoreAdmin: "digentra_restore_admin",
      runtime: "digentra_app"
    });
    expect(JSON.stringify(evidence)).not.toMatch(/postgres:\/\/|secret|DATABASE_/u);
    expect(queries.join("\n")).not.toMatch(/SELECT\s+\*/iu);

    const analysis = analyzeDatabaseCredentialIsolationEvidence(evidence, { now });

    expect(analysis.ok).toBe(true);
  });

  it("fails closed when the backup URL or live role catalog breaks isolation", async () => {
    const { client } = createCredentialIsolationClient({
      rolbypassrls: true,
      rolname: "digentra_backup"
    });

    await expect(
      buildDatabaseCredentialIsolationEvidence(client, {
        capturedAt: now,
        env: {
          ...env,
          DATABASE_BACKUP_URL:
            "postgres://digentra_app:secret@db.example:5432/digentra_classroom",
          DATABASE_RESTORE_ADMIN_URL:
            "postgres://digentra_restore:secret@db.example:5432/postgres"
        },
        environment: "cloudflare-production",
        reviewedBy: "Database Owner",
        reviewTicket: "CHG-2026-06-21"
      })
    ).rejects.toThrow(/credential isolation/i);
  });
});
