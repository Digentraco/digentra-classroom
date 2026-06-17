import type { PoolClient } from "pg";

export interface DatabaseObservabilitySnapshot {
  activity: {
    activeConnections: number;
    idleInTransactionConnections: number;
    waitingOnLocks: number;
  };
  indexHealth: {
    indexCount: number;
    invalidIndexCount: number;
    invalidIndexNames: string[];
  };
  migrationHistory: {
    appliedCount: number;
    dirtyCount: number;
    latestAppliedAt: string | null;
  };
  rlsPolicyHealth: {
    enabledTenantTables: number;
    policyCount: number;
  };
  runtimeSettings: {
    applicationName: string | null;
    databaseName: string;
    idleInTransactionSessionTimeout: string;
    lockTimeout: string;
    serverVersionNum: number;
    statementTimeout: string;
    userName: string;
  };
  tableStats: {
    estimatedDeadRows: number;
    estimatedLiveRows: number;
    indexScans: number;
    lastAnalyze: string | null;
    lastVacuum: string | null;
    relationExists: boolean;
    sequentialScans: number;
    tableName: string;
  }[];
}

export interface DatabaseObservabilityEvaluation {
  failures: string[];
  missingTenantTableStats: string[];
}

interface SnapshotOptions {
  expectedMigrationCount: number;
  tenantScopedTables: string[];
}

function toNumber(value: string | number | null | undefined): number {
  if (typeof value === "number") {
    return value;
  }

  return Number(value ?? 0);
}

function asIsoString(value: Date | string | null): string | null {
  if (!value) {
    return null;
  }

  return value instanceof Date ? value.toISOString() : value;
}

function parsePostgresTextArray(value: string[] | string | null | undefined): string[] {
  if (Array.isArray(value)) {
    return value;
  }

  if (!value || value === "{}") {
    return [];
  }

  return value
    .replace(/^\{|\}$/g, "")
    .split(",")
    .map((item) => item.trim().replace(/^"|"$/g, ""))
    .filter(Boolean);
}

function settingIsDisabled(value: string): boolean {
  return ["0", "0ms", "0s"].includes(value.trim().toLowerCase());
}

export async function buildDatabaseObservabilitySnapshot(
  client: PoolClient,
  tenantScopedTables: string[]
): Promise<DatabaseObservabilitySnapshot> {
  const runtimeSettings = await client.query<{
    applicationName: string | null;
    databaseName: string;
    idleInTransactionSessionTimeout: string;
    lockTimeout: string;
    serverVersionNum: string;
    statementTimeout: string;
    userName: string;
  }>(
    `
      SELECT
        current_database() AS "databaseName",
        current_user AS "userName",
        current_setting('server_version_num') AS "serverVersionNum",
        current_setting('statement_timeout') AS "statementTimeout",
        current_setting('lock_timeout') AS "lockTimeout",
        current_setting('idle_in_transaction_session_timeout') AS "idleInTransactionSessionTimeout",
        NULLIF(current_setting('application_name', true), '') AS "applicationName"
    `
  );
  const migrationHistory = await client.query<{
    appliedCount: string;
    dirtyCount: string;
    latestAppliedAt: Date | null;
  }>(
    `
      SELECT
        COUNT(*)::TEXT AS "appliedCount",
        COUNT(*) FILTER (WHERE dirty)::TEXT AS "dirtyCount",
        MAX(applied_at) AS "latestAppliedAt"
      FROM enterprise_schema_migrations
    `
  );
  const tableStats = await client.query<{
    estimatedDeadRows: string;
    estimatedLiveRows: string;
    indexScans: string;
    lastAnalyze: Date | null;
    lastVacuum: Date | null;
    relationExists: boolean;
    sequentialScans: string;
    tableName: string;
  }>(
    `
      WITH expected_tables(table_name) AS (
        SELECT unnest($1::TEXT[])
      )
      SELECT
        e.table_name AS "tableName",
        c.oid IS NOT NULL AS "relationExists",
        COALESCE(s.n_live_tup, 0)::TEXT AS "estimatedLiveRows",
        COALESCE(s.n_dead_tup, 0)::TEXT AS "estimatedDeadRows",
        COALESCE(s.seq_scan, 0)::TEXT AS "sequentialScans",
        COALESCE(s.idx_scan, 0)::TEXT AS "indexScans",
        GREATEST(s.last_vacuum, s.last_autovacuum) AS "lastVacuum",
        GREATEST(s.last_analyze, s.last_autoanalyze) AS "lastAnalyze"
      FROM expected_tables e
      LEFT JOIN pg_class c ON c.relname = e.table_name
      LEFT JOIN pg_namespace n ON n.oid = c.relnamespace AND n.nspname = 'public'
      LEFT JOIN pg_stat_user_tables s ON s.schemaname = 'public' AND s.relname = e.table_name
      WHERE n.nspname = 'public' OR c.oid IS NULL
      ORDER BY e.table_name
    `,
    [tenantScopedTables]
  );
  const indexHealth = await client.query<{
    indexCount: string;
    invalidIndexCount: string;
    invalidIndexNames: string[] | string | null;
  }>(
    `
      SELECT
        COUNT(*)::TEXT AS "indexCount",
        COUNT(*) FILTER (WHERE NOT i.indisvalid OR NOT i.indisready)::TEXT AS "invalidIndexCount",
        COALESCE(
          ARRAY_AGG(idx.relname ORDER BY idx.relname)
            FILTER (WHERE NOT i.indisvalid OR NOT i.indisready),
          ARRAY[]::TEXT[]
        ) AS "invalidIndexNames"
      FROM pg_index i
      JOIN pg_class idx ON idx.oid = i.indexrelid
      JOIN pg_class t ON t.oid = i.indrelid
      JOIN pg_namespace n ON n.oid = t.relnamespace
      WHERE n.nspname = 'public'
        AND (t.relname LIKE 'enterprise_%' OR t.relname LIKE 'digentra_%')
    `
  );
  const rlsPolicyHealth = await client.query<{
    enabledTenantTables: string;
    policyCount: string;
  }>(
    `
      WITH expected_tables(table_name) AS (
        SELECT unnest($1::TEXT[])
      )
      SELECT
        COUNT(*) FILTER (WHERE c.relrowsecurity)::TEXT AS "enabledTenantTables",
        COUNT(DISTINCT e.table_name || ':' || p.policyname)::TEXT AS "policyCount"
      FROM expected_tables e
      LEFT JOIN pg_class c ON c.relname = e.table_name
      LEFT JOIN pg_namespace n ON n.oid = c.relnamespace AND n.nspname = 'public'
      LEFT JOIN pg_policies p ON p.schemaname = 'public' AND p.tablename = e.table_name
      WHERE n.nspname = 'public' OR c.oid IS NULL
    `,
    [tenantScopedTables]
  );
  const activity = await client.query<{
    activeConnections: string;
    idleInTransactionConnections: string;
    waitingOnLocks: string;
  }>(
    `
      SELECT
        COUNT(*) FILTER (WHERE state = 'active')::TEXT AS "activeConnections",
        COUNT(*) FILTER (WHERE state = 'idle in transaction')::TEXT AS "idleInTransactionConnections",
        COUNT(*) FILTER (WHERE wait_event_type = 'Lock')::TEXT AS "waitingOnLocks"
      FROM pg_stat_activity
      WHERE datname = current_database()
    `
  );
  const runtimeRow = runtimeSettings.rows[0];
  const migrationRow = migrationHistory.rows[0];
  const indexRow = indexHealth.rows[0];
  const rlsRow = rlsPolicyHealth.rows[0];
  const activityRow = activity.rows[0];

  return {
    activity: {
      activeConnections: toNumber(activityRow?.activeConnections),
      idleInTransactionConnections: toNumber(activityRow?.idleInTransactionConnections),
      waitingOnLocks: toNumber(activityRow?.waitingOnLocks)
    },
    indexHealth: {
      indexCount: toNumber(indexRow?.indexCount),
      invalidIndexCount: toNumber(indexRow?.invalidIndexCount),
      invalidIndexNames: parsePostgresTextArray(indexRow?.invalidIndexNames)
    },
    migrationHistory: {
      appliedCount: toNumber(migrationRow?.appliedCount),
      dirtyCount: toNumber(migrationRow?.dirtyCount),
      latestAppliedAt: asIsoString(migrationRow?.latestAppliedAt ?? null)
    },
    rlsPolicyHealth: {
      enabledTenantTables: toNumber(rlsRow?.enabledTenantTables),
      policyCount: toNumber(rlsRow?.policyCount)
    },
    runtimeSettings: {
      applicationName: runtimeRow?.applicationName ?? null,
      databaseName: runtimeRow?.databaseName ?? "",
      idleInTransactionSessionTimeout: runtimeRow?.idleInTransactionSessionTimeout ?? "",
      lockTimeout: runtimeRow?.lockTimeout ?? "",
      serverVersionNum: toNumber(runtimeRow?.serverVersionNum),
      statementTimeout: runtimeRow?.statementTimeout ?? "",
      userName: runtimeRow?.userName ?? ""
    },
    tableStats: tableStats.rows.map((row) => ({
      estimatedDeadRows: toNumber(row.estimatedDeadRows),
      estimatedLiveRows: toNumber(row.estimatedLiveRows),
      indexScans: toNumber(row.indexScans),
      lastAnalyze: asIsoString(row.lastAnalyze),
      lastVacuum: asIsoString(row.lastVacuum),
      relationExists: row.relationExists,
      sequentialScans: toNumber(row.sequentialScans),
      tableName: row.tableName
    }))
  };
}

export function evaluateDatabaseObservabilitySnapshot(
  snapshot: DatabaseObservabilitySnapshot,
  options: SnapshotOptions
): DatabaseObservabilityEvaluation {
  const observedTables = new Set(
    snapshot.tableStats.filter((table) => table.relationExists).map((table) => table.tableName)
  );
  const missingTenantTableStats = options.tenantScopedTables.filter(
    (table) => !observedTables.has(table)
  );
  const failures = [
    snapshot.runtimeSettings.databaseName ? undefined : "missing-database-identity",
    snapshot.runtimeSettings.serverVersionNum > 0 ? undefined : "missing-server-version",
    settingIsDisabled(snapshot.runtimeSettings.statementTimeout)
      ? "statement-timeout-disabled"
      : undefined,
    snapshot.migrationHistory.appliedCount >= options.expectedMigrationCount
      ? undefined
      : "missing-applied-migrations",
    snapshot.migrationHistory.dirtyCount === 0 ? undefined : "dirty-migration-history",
    missingTenantTableStats.length ? "missing-tenant-table-stats" : undefined,
    snapshot.rlsPolicyHealth.enabledTenantTables >= options.tenantScopedTables.length
      ? undefined
      : "missing-rls-observability",
    snapshot.rlsPolicyHealth.policyCount >= options.tenantScopedTables.length
      ? undefined
      : "missing-policy-observability",
    snapshot.indexHealth.invalidIndexCount === 0 ? undefined : "invalid-indexes",
    snapshot.activity.waitingOnLocks === 0 ? undefined : "lock-waits-detected"
  ].filter((failure): failure is string => Boolean(failure));

  return {
    failures,
    missingTenantTableStats
  };
}
