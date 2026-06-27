import { describe, expect, it } from "vitest";
import {
  loadMigrationFiles,
  migrationChecksum,
  parseMigrationFile
} from "./migrationFiles";

describe("migration files", () => {
  it("parses up and down SQL with a stable checksum", () => {
    const content = `-- migrate:up
CREATE TABLE example (id TEXT PRIMARY KEY);

-- migrate:down
DROP TABLE example;
`;

    const migration = parseMigrationFile("001_example.sql", content);

    expect(migration.name).toBe("001_example.sql");
    expect(migration.upSql).toContain("CREATE TABLE example");
    expect(migration.downSql).toContain("DROP TABLE example");
    expect(migration.checksum).toBe(migrationChecksum(content));
  });

  it("marks no-transaction migrations for concurrent index operations", () => {
    const content = `-- migrate:up
-- migrate:no-transaction
CREATE INDEX CONCURRENTLY example_idx ON example (id);

-- migrate:down
DROP INDEX CONCURRENTLY example_idx;
`;

    const migration = parseMigrationFile("002_index.sql", content);

    expect(migration.noTransaction).toBe(true);
    expect(migration.upSql).toContain("CREATE INDEX CONCURRENTLY");
  });

  it("rejects files without an up marker", () => {
    expect(() => parseMigrationFile("broken.sql", "SELECT 1;")).toThrow(
      "broken.sql is missing -- migrate:up."
    );
  });

  it("loads the enterprise foundation migration", async () => {
    const migrations = await loadMigrationFiles();

    expect(migrations.map((migration) => migration.name)).toContain(
      "001_enterprise_foundation.sql"
    );
    expect(migrations.map((migration) => migration.name)).toContain(
      "008_compliance_policy_lifecycle_indexes.sql"
    );
    expect(migrations.map((migration) => migration.name)).toContain(
      "009_compliance_policy_payload_gin.sql"
    );
    expect(migrations[0]?.upSql).toContain("CREATE TABLE enterprise_tenants");
    expect(migrations[0]?.upSql).toContain("ENABLE ROW LEVEL SECURITY");
  });

  it("keeps operational usage report period indexes outside migration transactions", async () => {
    const migrations = await loadMigrationFiles();
    const migration = migrations.find(
      (candidate) => candidate.name === "110_operational_usage_report_period_indexes.sql"
    );

    expect(migration?.noTransaction).toBe(true);
    expect(migration?.upSql).toContain("CREATE INDEX CONCURRENTLY");
    expect(migration?.downSql).toContain("DROP INDEX CONCURRENTLY");
  });

  it("keeps runtime role grant reconciliation rollbacks fail closed", async () => {
    const migrations = await loadMigrationFiles();
    const grantMigrations = migrations.filter((candidate) =>
      [
        "111_runtime_role_grant_drift_reconciliation.sql",
        "112_runtime_role_grant_restore_drill_reconciliation.sql"
      ].includes(candidate.name)
    );

    expect(grantMigrations).toHaveLength(2);

    for (const migration of grantMigrations) {
      expect(migration.downSql).toContain("Runtime-role grant rollback must remain fail-closed.");
      expect(migration.downSql).toContain("REVOKE SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public FROM digentra_app");
      expect(migration.downSql).not.toContain("GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO digentra_app");
      expect(migration.downSql).not.toContain("GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO digentra_app");
    }
  });
});
