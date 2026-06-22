import { describe, expect, it } from "vitest";
import type { Pool } from "pg";
import {
  assertNoDirtyMigrations,
  assertNoUnknownAppliedMigrations,
  dirtyMigrationNames,
  guardDeprecatedOutboxSmokeTenantPruneMigration,
  migrateToLatest,
  splitMigrationSqlStatements,
  unknownAppliedMigrationNames,
  type AppliedMigration
} from "./migrate";
import {
  loadMigrationFiles,
  type MigrationFile
} from "./migrationFiles";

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
  function migrationSafetyClient(candidateCount: number) {
    const queries: string[] = [];

    return {
      client: {
        query: async (sql: string) => {
          queries.push(sql);

          return {
            rows: [{ candidate_count: String(candidateCount) }]
          };
        }
      },
      queries
    };
  }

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

  it("does not preflight deprecated outbox smoke tenant prune migrations outside production", async () => {
    const { client, queries } = migrationSafetyClient(5);

    await expect(
      guardDeprecatedOutboxSmokeTenantPruneMigration({
        client,
        env: { NODE_ENV: "test" },
        migration: { name: "053_prune_outbox_smoke_tenants.sql" }
      })
    ).resolves.toBe("execute");
    expect(queries).toEqual([]);
  });

  it("records deprecated outbox smoke tenant prune migrations as production no-ops when no candidate rows exist", async () => {
    const { client, queries } = migrationSafetyClient(0);

    await expect(
      guardDeprecatedOutboxSmokeTenantPruneMigration({
        client,
        env: { NODE_ENV: "production" },
        migration: { name: "054_force_prune_outbox_smoke_tenants.sql" }
      })
    ).resolves.toBe("skip-production-noop");
    expect(queries).toHaveLength(1);
    expect(queries[0]).toContain("COUNT(*)::TEXT AS candidate_count");
    expect(queries[0]).toContain("external_key LIKE 'tenant_outbox_smoke_%'");
    expect(queries[0]).toContain("settings->>'smoke' = 'enterprise-ai-outbox-dispatcher'");
  });

  it("blocks deprecated outbox smoke tenant prune migrations in production when candidate rows exist", async () => {
    const { client } = migrationSafetyClient(2);

    await expect(
      guardDeprecatedOutboxSmokeTenantPruneMigration({
        client,
        env: { NODE_ENV: "production" },
        migration: { name: "053_prune_outbox_smoke_tenants.sql" }
      })
    ).rejects.toThrow(
      "deprecated destructive outbox smoke tenant prune migration and is blocked in production because 2 candidate tenant row(s) exist"
    );
  });

  it("blocks production deprecated outbox smoke tenant prune migrations before dirty history is inserted", async () => {
    const migrations = await loadMigrationFiles();
    const targetIndex = migrations.findIndex(
      (migration) => migration.name === "053_prune_outbox_smoke_tenants.sql"
    );
    const appliedRows = migrations.slice(0, targetIndex).map((migration) => ({
      checksum: migration.checksum,
      dirty: false,
      name: migration.name
    }));
    const insertQueries: string[] = [];
    const fakeClient = {
      query: async (sql: string) => {
        if (sql.includes("SELECT name, checksum, dirty FROM enterprise_schema_migrations")) {
          return { rows: appliedRows };
        }

        if (sql.includes("COUNT(*)::TEXT AS candidate_count")) {
          return { rows: [{ candidate_count: "2" }] };
        }

        if (sql.includes("INSERT INTO enterprise_schema_migrations")) {
          insertQueries.push(sql);
        }

        return { rows: [] };
      },
      release: () => undefined
    };
    const fakePool = {
      connect: async () => fakeClient
    };
    const originalNodeEnv = process.env.NODE_ENV;

    process.env.NODE_ENV = "production";
    try {
      await expect(migrateToLatest(fakePool as unknown as Pool)).rejects.toThrow(
        "053_prune_outbox_smoke_tenants.sql is a deprecated destructive outbox smoke tenant prune migration and is blocked in production because 2 candidate tenant row(s) exist"
      );
    } finally {
      process.env.NODE_ENV = originalNodeEnv;
    }

    expect(insertQueries).toEqual([]);
  });
});
