import { performance } from "perf_hooks";
import { Pool, PoolClient } from "pg";
import { loadDatabaseMigrationConfig } from "./config";
import {
  loadMigrationFiles,
  MigrationFile
} from "./migrationFiles";
import {
  closePostgresPool,
  createPostgresPool
} from "./pool";
import {
  isProductionRuntime,
  type ProductionRuntimeEnvironment
} from "../config/productionRuntime";

export interface AppliedMigration {
  checksum: string;
  dirty: boolean;
  name: string;
}

interface MigrationRunResult {
  applied: string[];
  productionNoops: string[];
  skipped: string[];
}

const migrationLockKey = "digentra_classroom_enterprise_migrations";
const roleNamePattern = /^[a-z_][a-z0-9_]{2,62}$/;

interface MigrationSessionGuardConfig {
  idleInTransactionSessionTimeoutMs: number;
  lockTimeoutMs: number;
  statementTimeoutMs: number;
}

type MigrationExecutionPlan = "execute" | "skip-production-noop";

interface MigrationSafetyClient {
  query: (
    queryText: string
  ) => Promise<{ rows: { candidate_count?: string }[] }>;
}

const deprecatedOutboxSmokeTenantPruneMigrations = new Set([
  "053_prune_outbox_smoke_tenants.sql",
  "054_force_prune_outbox_smoke_tenants.sql"
]);

const outboxSmokeTenantPrunePredicate =
  "external_key LIKE 'tenant_outbox_smoke_%' AND settings->>'smoke' = 'enterprise-ai-outbox-dispatcher'";

function sqlIdentifier(value: string): string {
  if (!roleNamePattern.test(value)) {
    throw new Error("DB_OWNER_ROLE must be a valid PostgreSQL role identifier.");
  }

  return `"${value.replace(/"/g, '""')}"`;
}

function positiveIntegerEnv(name: string, fallback: number): number {
  const raw = process.env[name]?.trim();

  if (!raw) {
    return fallback;
  }

  const value = Number(raw);

  if (!Number.isInteger(value) || value < 1) {
    throw new Error(`${name} must be a positive integer.`);
  }

  return value;
}

function positiveIntegerEnvWithFallback(primaryName: string, fallbackName: string, fallback: number): number {
  const primary = process.env[primaryName]?.trim();

  if (primary) {
    return positiveIntegerEnv(primaryName, fallback);
  }

  return positiveIntegerEnv(fallbackName, fallback);
}

function migrationSessionGuardConfig(): MigrationSessionGuardConfig {
  return {
    idleInTransactionSessionTimeoutMs: positiveIntegerEnvWithFallback(
      "DB_MIGRATION_IDLE_IN_TRANSACTION_SESSION_TIMEOUT_MS",
      "DB_IDLE_IN_TRANSACTION_SESSION_TIMEOUT_MS",
      60_000
    ),
    lockTimeoutMs: positiveIntegerEnvWithFallback(
      "DB_MIGRATION_LOCK_TIMEOUT_MS",
      "DB_LOCK_TIMEOUT_MS",
      5_000
    ),
    statementTimeoutMs: positiveIntegerEnvWithFallback(
      "DB_MIGRATION_STATEMENT_TIMEOUT_MS",
      "DB_STATEMENT_TIMEOUT_MS",
      300_000
    )
  };
}

async function applyMigrationSessionGuards(client: PoolClient): Promise<void> {
  const guardConfig = migrationSessionGuardConfig();

  await client.query("SELECT set_config('lock_timeout', $1, false)", [
    `${guardConfig.lockTimeoutMs}ms`
  ]);
  await client.query("SELECT set_config('idle_in_transaction_session_timeout', $1, false)", [
    `${guardConfig.idleInTransactionSessionTimeoutMs}ms`
  ]);
  await client.query("SELECT set_config('statement_timeout', $1, false)", [
    `${guardConfig.statementTimeoutMs}ms`
  ]);
  await client.query("SELECT set_config('search_path', $1, false)", ["public"]);
}

async function maybeSetMigrationOwnerRole(client: PoolClient): Promise<boolean> {
  const ownerRole = process.env.DB_OWNER_ROLE?.trim();

  if (!ownerRole) {
    return false;
  }

  const currentRole = await client.query<{ current_user: string }>("SELECT current_user");

  if (currentRole.rows[0]?.current_user === ownerRole) {
    return false;
  }

  await client.query(`SET ROLE ${sqlIdentifier(ownerRole)}`);
  return true;
}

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
  await client.query(`
    ALTER TABLE enterprise_schema_migrations
    ADD COLUMN IF NOT EXISTS dirty BOOLEAN NOT NULL DEFAULT false
  `);
}

async function loadAppliedMigrations(client: PoolClient): Promise<Map<string, AppliedMigration>> {
  const result = await client.query<AppliedMigration>(
    "SELECT name, checksum, dirty FROM enterprise_schema_migrations ORDER BY name"
  );

  return new Map(result.rows.map((row) => [row.name, row]));
}

export function dirtyMigrationNames(applied: Iterable<AppliedMigration>): string[] {
  return Array.from(applied)
    .filter((migration) => migration.dirty)
    .map((migration) => migration.name);
}

export function unknownAppliedMigrationNames(
  migrations: MigrationFile[],
  applied: Map<string, AppliedMigration>
): string[] {
  const migrationNames = new Set(migrations.map((migration) => migration.name));

  return Array.from(applied.keys()).filter((name) => !migrationNames.has(name));
}

function hasExecutableSql(statement: string): boolean {
  return Boolean(
    statement
      .replace(/--.*$/gm, "")
      .replace(/\/\*[\s\S]*?\*\//g, "")
      .trim()
  );
}

function dollarQuoteTagAt(sql: string, index: number): string | undefined {
  const match = sql.slice(index).match(/^\$[A-Za-z_][A-Za-z0-9_]*\$|^\$\$/);
  return match?.[0];
}

export function splitMigrationSqlStatements(sql: string): string[] {
  const statements: string[] = [];
  let current = "";
  let blockComment = false;
  let dollarQuoteTag: string | undefined;
  let doubleQuote = false;
  let lineComment = false;
  let singleQuote = false;

  for (let index = 0; index < sql.length; index += 1) {
    const char = sql[index];
    const next = sql[index + 1];

    if (lineComment) {
      current += char;
      if (char === "\n") {
        lineComment = false;
      }
      continue;
    }

    if (blockComment) {
      current += char;
      if (char === "*" && next === "/") {
        current += next;
        index += 1;
        blockComment = false;
      }
      continue;
    }

    if (dollarQuoteTag) {
      if (sql.startsWith(dollarQuoteTag, index)) {
        current += dollarQuoteTag;
        index += dollarQuoteTag.length - 1;
        dollarQuoteTag = undefined;
      } else {
        current += char;
      }
      continue;
    }

    if (singleQuote) {
      current += char;
      if (char === "'" && next === "'") {
        current += next;
        index += 1;
      } else if (char === "'") {
        singleQuote = false;
      }
      continue;
    }

    if (doubleQuote) {
      current += char;
      if (char === "\"" && next === "\"") {
        current += next;
        index += 1;
      } else if (char === "\"") {
        doubleQuote = false;
      }
      continue;
    }

    if (char === "-" && next === "-") {
      current += char;
      current += next;
      index += 1;
      lineComment = true;
      continue;
    }

    if (char === "/" && next === "*") {
      current += char;
      current += next;
      index += 1;
      blockComment = true;
      continue;
    }

    if (char === "'") {
      current += char;
      singleQuote = true;
      continue;
    }

    if (char === "\"") {
      current += char;
      doubleQuote = true;
      continue;
    }

    if (char === "$") {
      const tag = dollarQuoteTagAt(sql, index);
      if (tag) {
        current += tag;
        index += tag.length - 1;
        dollarQuoteTag = tag;
        continue;
      }
    }

    if (char === ";") {
      if (hasExecutableSql(current)) {
        statements.push(current.trim());
      }
      current = "";
      continue;
    }

    current += char;
  }

  if (hasExecutableSql(current)) {
    statements.push(current.trim());
  }

  return statements;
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
    for (const statement of splitMigrationSqlStatements(sql)) {
      await client.query(statement);
    }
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

function deprecatedOutboxSmokeTenantPruneMigration(name: string): boolean {
  return deprecatedOutboxSmokeTenantPruneMigrations.has(name);
}

function rowCount(value: unknown): number {
  const parsed = typeof value === "number" ? value : Number(value);

  if (!Number.isInteger(parsed) || parsed < 0) {
    throw new Error("Deprecated outbox smoke tenant prune preflight returned an invalid row count.");
  }

  return parsed;
}

export async function guardDeprecatedOutboxSmokeTenantPruneMigration(input: {
  client: MigrationSafetyClient;
  env?: ProductionRuntimeEnvironment;
  migration: Pick<MigrationFile, "name">;
}): Promise<MigrationExecutionPlan> {
  if (!deprecatedOutboxSmokeTenantPruneMigration(input.migration.name)) {
    return "execute";
  }

  if (!isProductionRuntime(input.env ?? process.env)) {
    return "execute";
  }

  const result = await input.client.query(
    `
      SELECT COUNT(*)::TEXT AS candidate_count
      FROM enterprise_tenants
      WHERE ${outboxSmokeTenantPrunePredicate}
    `
  );
  const candidateCount = rowCount(result.rows[0]?.candidate_count);

  if (candidateCount > 0) {
    throw new Error(
      `${input.migration.name} is a deprecated destructive outbox smoke tenant prune migration and is blocked in production because ${candidateCount} candidate tenant row(s) exist. Run an audited maintenance workflow with explicit tenant UUID allowlist, dry-run evidence, backup checkpoint, max-row limit, and change approval instead of deleting tenants from the normal migration path.`
    );
  }

  return "skip-production-noop";
}

async function withMigrationLock<T>(
  pool: Pool,
  callback: (client: PoolClient) => Promise<T>
): Promise<T> {
  const client = await pool.connect();
  let ownerRoleSet = false;

  try {
    await applyMigrationSessionGuards(client);
    await client.query("SELECT pg_advisory_lock(hashtext($1))", [migrationLockKey]);
    ownerRoleSet = await maybeSetMigrationOwnerRole(client);
    await ensureMigrationTable(client);
    return await callback(client);
  } finally {
    if (ownerRoleSet) {
      await client.query("RESET ROLE").catch(() => {
        // Keep the original migration error if one exists.
      });
    }
    await client.query("SELECT pg_advisory_unlock(hashtext($1))", [migrationLockKey]).catch(() => {
      // The connection is being released anyway; keep the original error if one exists.
    });
    client.release();
  }
}

async function withDefaultMigrationPool<T>(callback: (pool: Pool) => Promise<T>): Promise<T> {
  const pool = createPostgresPool(loadDatabaseMigrationConfig());

  try {
    return await callback(pool);
  } finally {
    await pool.end();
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

export function assertNoDirtyMigrations(applied: Map<string, AppliedMigration>): void {
  const dirtyNames = dirtyMigrationNames(applied.values());

  if (dirtyNames.length) {
    throw new Error(
      `Database migration history is dirty for ${dirtyNames.join(", ")}. Inspect the database and ship a corrective migration or reconcile the migration record before applying new migrations.`
    );
  }
}

export function assertNoUnknownAppliedMigrations(
  migrations: MigrationFile[],
  applied: Map<string, AppliedMigration>
): void {
  const unknownNames = unknownAppliedMigrationNames(migrations, applied);

  if (unknownNames.length) {
    throw new Error(
      `Database migration history contains unknown applied migration(s): ${unknownNames.join(", ")}. Restore the matching migration file or reconcile the database with a forward corrective migration before applying new migrations.`
    );
  }
}

export async function migrateToLatest(pool?: Pool): Promise<MigrationRunResult> {
  const migrations = await loadMigrationFiles();
  const run = async (activePool: Pool) =>
    withMigrationLock(activePool, async (client) => {
      const applied = await loadAppliedMigrations(client);
      assertNoDirtyMigrations(applied);
      assertNoUnknownAppliedMigrations(migrations, applied);
      assertNoChecksumDrift(migrations, applied);

      const result: MigrationRunResult = {
        applied: [],
        productionNoops: [],
        skipped: []
      };

      for (const migration of migrations) {
        if (applied.has(migration.name)) {
          result.skipped.push(migration.name);
          continue;
        }

        const executionPlan = await guardDeprecatedOutboxSmokeTenantPruneMigration({
          client,
          migration
        });

        await client.query(
          `
            INSERT INTO enterprise_schema_migrations (name, checksum, execution_ms, dirty)
            VALUES ($1, $2, 0, TRUE)
          `,
          [migration.name, migration.checksum]
        );
        const executionMs =
          executionPlan === "skip-production-noop"
            ? 0
            : await runMigrationSql(client, migration, "up");
        await client.query(
          `
            UPDATE enterprise_schema_migrations
            SET execution_ms = $3,
                dirty = FALSE,
                applied_at = now()
            WHERE name = $1 AND checksum = $2
          `,
          [migration.name, migration.checksum, executionMs]
        );
        result.applied.push(migration.name);
        if (executionPlan === "skip-production-noop") {
          result.productionNoops.push(migration.name);
        }
      }

      return result;
    });

  return pool ? run(pool) : withDefaultMigrationPool(run);
}

export async function migrationStatus(pool?: Pool) {
  const migrations = await loadMigrationFiles();
  const run = async (activePool: Pool) =>
    withMigrationLock(activePool, async (client) => {
      const applied = await loadAppliedMigrations(client);
      assertNoDirtyMigrations(applied);
      assertNoUnknownAppliedMigrations(migrations, applied);
      assertNoChecksumDrift(migrations, applied);

      return migrations.map((migration) => ({
        checksum: migration.checksum,
        name: migration.name,
        status: applied.has(migration.name) ? "applied" : "pending"
      }));
    });

  return pool ? run(pool) : withDefaultMigrationPool(run);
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
