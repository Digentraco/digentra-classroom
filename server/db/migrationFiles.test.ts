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
});
