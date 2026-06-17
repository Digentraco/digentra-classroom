import { performance } from "perf_hooks";
import { Pool, PoolClient } from "pg";
import {
  loadMigrationFiles,
  MigrationFile
} from "./migrationFiles";
import {
  closePostgresPool,
  getPostgresPool
} from "./pool";

interface AppliedMigration {
  checksum: string;
  name: string;
}

interface MigrationRunResult {
  applied: string[];
  skipped: string[];
}

const migrationLockKey = "digentra_classroom_enterprise_migrations";

async function ensureMigrationTable(client: PoolClient): Promise<void> {
  await client.query(`
    CREATE TABLE IF NOT EXISTS enterprise_schema_migrations (
      name TEXT PRIMARY KEY,
      checksum TEXT NOT NULL,
      applied_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      execution_ms INTEGER NOT NULL,
      dirty BOOLEAN NOT NULL DEFAULT false
    )
  `);
}

async function loadAppliedMigrations(client: PoolClient): Promise<Map<string, AppliedMigration>> {
  const result = await client.query<AppliedMigration>(
    "SELECT name, checksum FROM enterprise_schema_migrations ORDER BY name"
  );

  return new Map(result.rows.map((row) => [row.name, row]));
}

async function runMigrationSql(
  client: PoolClient,
  migration: MigrationFile,
  direction: "up" | "down"
): Promise<number> {
  const sql = direction === "up" ? migration.upSql : migration.downSql;

  if (!sql) {
    throw new Error(`${migration.name} does not define a ${direction} migration.`);
  }

  const startedAt = performance.now();

  if (migration.noTransaction) {
    await client.query(sql);
  } else {
    await client.query("BEGIN");
    try {
      await client.query(sql);
      await client.query("COMMIT");
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    }
  }

  return Math.round(performance.now() - startedAt);
}

async function withMigrationLock<T>(
  pool: Pool,
  callback: (client: PoolClient) => Promise<T>
): Promise<T> {
  const client = await pool.connect();

  try {
    await client.query("SELECT pg_advisory_lock(hashtext($1))", [migrationLockKey]);
    await ensureMigrationTable(client);
    return await callback(client);
  } finally {
    await client.query("SELECT pg_advisory_unlock(hashtext($1))", [migrationLockKey]).catch(() => {
      // The connection is being released anyway; keep the original error if one exists.
    });
    client.release();
  }
}

function assertNoChecksumDrift(
  migrations: MigrationFile[],
  applied: Map<string, AppliedMigration>
): void {
  for (const migration of migrations) {
    const appliedMigration = applied.get(migration.name);

    if (appliedMigration && appliedMigration.checksum !== migration.checksum) {
      throw new Error(
        `${migration.name} checksum changed after being applied. Create a new migration instead of editing deployed migrations.`
      );
    }
  }
}

export async function migrateToLatest(pool = getPostgresPool()): Promise<MigrationRunResult> {
  const migrations = await loadMigrationFiles();

  return withMigrationLock(pool, async (client) => {
    const applied = await loadAppliedMigrations(client);
    assertNoChecksumDrift(migrations, applied);

    const result: MigrationRunResult = {
      applied: [],
      skipped: []
    };

    for (const migration of migrations) {
      if (applied.has(migration.name)) {
        result.skipped.push(migration.name);
        continue;
      }

      const executionMs = await runMigrationSql(client, migration, "up");
      await client.query(
        `
          INSERT INTO enterprise_schema_migrations (name, checksum, execution_ms)
          VALUES ($1, $2, $3)
        `,
        [migration.name, migration.checksum, executionMs]
      );
      result.applied.push(migration.name);
    }

    return result;
  });
}

export async function migrationStatus(pool = getPostgresPool()) {
  const migrations = await loadMigrationFiles();

  return withMigrationLock(pool, async (client) => {
    const applied = await loadAppliedMigrations(client);
    assertNoChecksumDrift(migrations, applied);

    return migrations.map((migration) => ({
      checksum: migration.checksum,
      name: migration.name,
      status: applied.has(migration.name) ? "applied" : "pending"
    }));
  });
}

async function main(): Promise<void> {
  const command = process.argv[2] || "up";

  if (command === "status") {
    console.log(JSON.stringify(await migrationStatus(), null, 2));
    return;
  }

  if (command !== "up") {
    throw new Error(`Unknown db:migrate command "${command}". Use "up" or "status".`);
  }

  const result = await migrateToLatest();
  console.log(
    JSON.stringify(
      {
        ok: true,
        ...result
      },
      null,
      2
    )
  );
}

if (require.main === module) {
  main()
    .catch((error) => {
      console.error(error);
      process.exitCode = 1;
    })
    .finally(() => {
      void closePostgresPool();
    });
}
