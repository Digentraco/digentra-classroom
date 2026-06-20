import { describe, expect, it } from "vitest";
import {
  assertNoDirtyMigrations,
  assertNoUnknownAppliedMigrations,
  dirtyMigrationNames,
  splitMigrationSqlStatements,
  unknownAppliedMigrationNames,
  type AppliedMigration
} from "./migrate";
import type { MigrationFile } from "./migrationFiles";

function appliedMigration(input: Partial<AppliedMigration> = {}): AppliedMigration {
  return {
    checksum: input.checksum ?? "checksum",
    dirty: input.dirty ?? false,
    name: input.name ?? "001_enterprise_foundation.sql"
  };
}

function migrationFile(name: string): MigrationFile {
  return {
    checksum: `${name}:checksum`,
    name,
    noTransaction: false,
    path: `/migrations/${name}`,
    upSql: "SELECT 1;"
  };
}

describe("enterprise migration runner safety", () => {
  it("identifies dirty migration history entries before applying more migrations", () => {
    const applied = [
      appliedMigration({ name: "001_enterprise_foundation.sql" }),
      appliedMigration({ dirty: true, name: "008_compliance_policy_lifecycle_indexes.sql" }),
      appliedMigration({ dirty: true, name: "009_compliance_policy_payload_gin.sql" })
    ];

    expect(dirtyMigrationNames(applied)).toEqual([
      "008_compliance_policy_lifecycle_indexes.sql",
      "009_compliance_policy_payload_gin.sql"
    ]);
  });

  it("fails closed when a prior migration is marked dirty", () => {
    const applied = new Map([
      [
        "008_compliance_policy_lifecycle_indexes.sql",
        appliedMigration({ dirty: true, name: "008_compliance_policy_lifecycle_indexes.sql" })
      ]
    ]);

    expect(() => assertNoDirtyMigrations(applied)).toThrow(
      "Database migration history is dirty for 008_compliance_policy_lifecycle_indexes.sql"
    );
  });

  it("identifies applied migration records that no longer have a migration file", () => {
    const migrations = [
      migrationFile("001_enterprise_foundation.sql"),
      migrationFile("002_identity_roster_extensions.sql")
    ];
    const applied = new Map([
      [
        "001_enterprise_foundation.sql",
        appliedMigration({ name: "001_enterprise_foundation.sql" })
      ],
      [
        "999_manual_hotfix.sql",
        appliedMigration({ name: "999_manual_hotfix.sql" })
      ]
    ]);

    expect(unknownAppliedMigrationNames(migrations, applied)).toEqual([
      "999_manual_hotfix.sql"
    ]);
  });

  it("fails closed when migration history contains unknown applied records", () => {
    const migrations = [migrationFile("001_enterprise_foundation.sql")];
    const applied = new Map([
      [
        "999_manual_hotfix.sql",
        appliedMigration({ name: "999_manual_hotfix.sql" })
      ]
    ]);

    expect(() => assertNoUnknownAppliedMigrations(migrations, applied)).toThrow(
      "Database migration history contains unknown applied migration(s): 999_manual_hotfix.sql"
    );
  });

  it("splits no-transaction migrations so concurrent indexes run outside implicit multi-statement transactions", () => {
    const statements = splitMigrationSqlStatements(`
      -- migrate:no-transaction
      ALTER TABLE "enterprise_sessions"
      ADD COLUMN IF NOT EXISTS note TEXT DEFAULT 'semi;colon';

      CREATE INDEX CONCURRENTLY IF NOT EXISTS enterprise_sessions_note_idx
      ON enterprise_sessions (tenant_id, note)
      WHERE note IS NOT NULL;

      DO $$
      BEGIN
        RAISE NOTICE 'keeps semicolons inside dollar blocks';
      END
      $$;

      DROP INDEX CONCURRENTLY IF EXISTS enterprise_sessions_old_idx;
    `);

    expect(statements).toHaveLength(4);
    expect(statements[0]).toContain("semi;colon");
    expect(statements[1]).toContain("CREATE INDEX CONCURRENTLY");
    expect(statements[2]).toContain("RAISE NOTICE 'keeps semicolons inside dollar blocks';");
    expect(statements[3]).toContain("DROP INDEX CONCURRENTLY");
  });
});
