import { performance } from "perf_hooks";
import {
  getPostgresPool,
  getPostgresPoolTelemetry,
  type PostgresPoolTelemetry
} from "./pool";
import { isProductionRuntime } from "../config/productionRuntime";
import { loadDatabaseRuntimeConfig } from "./config";
import { loadMigrationFiles } from "./migrationFiles";

interface QueryableClient {
  query<T extends Record<string, unknown> = Record<string, unknown>>(
    text: string,
    values?: unknown[]
  ): Promise<{ rows: T[] }>;
}

export interface RuntimeDatabaseReadinessEvidence {
  migrations: {
    appliedCount: number;
    dirtyCount: number;
    expectedCount: number;
    latestAppliedAt: string | null;
    pendingCount: number;
  };
  rls: {
    forceRlsTables: number;
    missingForceRlsTables: string[];
    missingPolicyTables: string[];
    missingRlsTables: string[];
    policyTables: number;
    rlsEnabledTables: number;
    tenantScopedTables: number;
  };
  runtime: {
    applicationName: string | null;
    databaseName: string;
    idleInTransactionSessionTimeout: string;
    lockTimeout: string;
    statementTimeout: string;
    userName: string;
  };
}

export interface DatabaseReadinessCheck {
  details: {
    evidence?: RuntimeDatabaseReadinessEvidence;
    failures?: string[];
    latencyMs?: number;
    message?: string;
    pool: PostgresPoolTelemetry;
  };
  name: "database";
  required: boolean;
  status: "fail" | "pass" | "skip";
}

function databaseIsRequired(): boolean {
  return (
    process.env.ENTERPRISE_STATE_BACKEND?.trim().toLowerCase() === "postgres" ||
    isProductionRuntime()
  );
}

function toNumber(value: string | number | null | undefined): number {
  if (typeof value === "number") {
    return value;
  }

  return Number(value ?? 0);
}

function asIsoString(value: Date | string | null | undefined): string | null {
  if (!value) {
    return null;
  }

  return value instanceof Date ? value.toISOString() : value;
}

function asStringArray(value: unknown): string[] {
  if (Array.isArray(value)) {
    return value.filter((item): item is string => typeof item === "string");
  }

  if (typeof value !== "string") {
    return [];
  }

  const trimmed = value.trim();

  if (!trimmed || trimmed === "{}") {
    return [];
  }

  if (trimmed.startsWith("[") && trimmed.endsWith("]")) {
    try {
      const parsed = JSON.parse(trimmed);
      return Array.isArray(parsed)
        ? parsed.filter((item): item is string => typeof item === "string")
        : [];
    } catch {
      return [];
    }
  }

  if (trimmed.startsWith("{") && trimmed.endsWith("}")) {
    return trimmed
      .slice(1, -1)
      .split(",")
      .map((item) => item.trim().replace(/^"|"$/g, ""))
      .filter(Boolean);
  }

  return [trimmed];
}

function settingIsDisabled(value: string): boolean {
  return ["0", "0ms", "0s"].includes(value.trim().toLowerCase());
}

export async function buildRuntimeDatabaseReadinessEvidence(
  client: QueryableClient,
  expectedMigrationCount: number
): Promise<RuntimeDatabaseReadinessEvidence> {
  const runtime = await client.query<{
    applicationName: string | null;
    databaseName: string;
    idleInTransactionSessionTimeout: string;
    lockTimeout: string;
    statementTimeout: string;
    userName: string;
  }>(
    `
      SELECT
        current_database() AS "databaseName",
        current_user AS "userName",
        current_setting('lock_timeout') AS "lockTimeout",
        current_setting('idle_in_transaction_session_timeout') AS "idleInTransactionSessionTimeout",
        current_setting('statement_timeout') AS "statementTimeout",
        NULLIF(current_setting('application_name', true), '') AS "applicationName"
    `
  );
  const migrations = await client.query<{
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
  const rls = await client.query<{
    forceRlsTables: string;
    missingForceRlsTables: string[] | null;
    missingPolicyTables: string[] | null;
    missingRlsTables: string[] | null;
    policyTables: string;
    rlsEnabledTables: string;
    tenantScopedTables: string;
  }>(
    `
      WITH tenant_tables AS (
        SELECT DISTINCT table_name
        FROM information_schema.columns
        WHERE table_schema = 'public'
          AND (column_name = 'tenant_id' OR table_name = 'enterprise_tenants')
      ),
      table_posture AS (
        SELECT
          t.table_name,
          COALESCE(c.relforcerowsecurity, false) AS force_rls_enabled,
          COALESCE(c.relrowsecurity, false) AS rls_enabled,
          COUNT(p.policyname) AS policy_count
        FROM tenant_tables t
        LEFT JOIN pg_class c ON c.relname = t.table_name
        LEFT JOIN pg_namespace n ON n.oid = c.relnamespace AND n.nspname = 'public'
        LEFT JOIN pg_policies p ON p.schemaname = 'public' AND p.tablename = t.table_name
        WHERE n.nspname = 'public' OR c.oid IS NULL
        GROUP BY t.table_name, c.relrowsecurity, c.relforcerowsecurity
      )
      SELECT
        COUNT(*)::TEXT AS "tenantScopedTables",
        COUNT(*) FILTER (WHERE rls_enabled)::TEXT AS "rlsEnabledTables",
        COUNT(*) FILTER (WHERE force_rls_enabled)::TEXT AS "forceRlsTables",
        COUNT(*) FILTER (WHERE policy_count > 0)::TEXT AS "policyTables",
        COALESCE(
          JSON_AGG(table_name ORDER BY table_name) FILTER (WHERE NOT rls_enabled),
          '[]'::JSON
        ) AS "missingRlsTables",
        COALESCE(
          JSON_AGG(table_name ORDER BY table_name) FILTER (WHERE NOT force_rls_enabled),
          '[]'::JSON
        ) AS "missingForceRlsTables",
        COALESCE(
          JSON_AGG(table_name ORDER BY table_name) FILTER (WHERE policy_count < 1),
          '[]'::JSON
        ) AS "missingPolicyTables"
      FROM table_posture
    `
  );
  const runtimeRow = runtime.rows[0];
  const migrationRow = migrations.rows[0];
  const rlsRow = rls.rows[0];
  const appliedCount = toNumber(migrationRow?.appliedCount);

  return {
    migrations: {
      appliedCount,
      dirtyCount: toNumber(migrationRow?.dirtyCount),
      expectedCount: expectedMigrationCount,
      latestAppliedAt: asIsoString(migrationRow?.latestAppliedAt),
      pendingCount: Math.max(0, expectedMigrationCount - appliedCount)
    },
    rls: {
      forceRlsTables: toNumber(rlsRow?.forceRlsTables),
      missingForceRlsTables: asStringArray(rlsRow?.missingForceRlsTables),
      missingPolicyTables: asStringArray(rlsRow?.missingPolicyTables),
      missingRlsTables: asStringArray(rlsRow?.missingRlsTables),
      policyTables: toNumber(rlsRow?.policyTables),
      rlsEnabledTables: toNumber(rlsRow?.rlsEnabledTables),
      tenantScopedTables: toNumber(rlsRow?.tenantScopedTables)
    },
    runtime: {
      applicationName: runtimeRow?.applicationName ?? null,
      databaseName: runtimeRow?.databaseName ?? "",
      idleInTransactionSessionTimeout: runtimeRow?.idleInTransactionSessionTimeout ?? "",
      lockTimeout: runtimeRow?.lockTimeout ?? "",
      statementTimeout: runtimeRow?.statementTimeout ?? "",
      userName: runtimeRow?.userName ?? ""
    }
  };
}

export function evaluateRuntimeDatabaseReadinessEvidence(
  evidence: RuntimeDatabaseReadinessEvidence
): string[] {
  return [
    evidence.runtime.databaseName ? undefined : "missing-database-identity",
    evidence.runtime.userName ? undefined : "missing-database-user",
    settingIsDisabled(evidence.runtime.statementTimeout)
      ? "statement-timeout-disabled"
      : undefined,
    settingIsDisabled(evidence.runtime.lockTimeout) ? "lock-timeout-disabled" : undefined,
    settingIsDisabled(evidence.runtime.idleInTransactionSessionTimeout)
      ? "idle-in-transaction-timeout-disabled"
      : undefined,
    evidence.migrations.appliedCount >= evidence.migrations.expectedCount
      ? undefined
      : "pending-applied-migrations",
    evidence.migrations.dirtyCount === 0 ? undefined : "dirty-migration-history",
    evidence.rls.tenantScopedTables > 0 ? undefined : "missing-tenant-scoped-tables",
    evidence.rls.missingRlsTables.length ? "tenant-table-rls-disabled" : undefined,
    evidence.rls.missingForceRlsTables.length
      ? "tenant-table-force-rls-missing"
      : undefined,
    evidence.rls.missingPolicyTables.length ? "tenant-table-policy-missing" : undefined
  ].filter((failure): failure is string => Boolean(failure));
}

export async function buildDatabaseReadinessCheck(): Promise<DatabaseReadinessCheck> {
  const required = databaseIsRequired();

  if (!process.env.DATABASE_URL?.trim()) {
    return {
      details: {
        message: required
          ? "DATABASE_URL is required when PostgreSQL enterprise state or production runtime is active."
          : "DATABASE_URL is not configured for this runtime.",
        pool: getPostgresPoolTelemetry()
      },
      name: "database",
      required,
      status: required ? "fail" : "skip"
    };
  }

  try {
    loadDatabaseRuntimeConfig();

    const expectedMigrationCount = (await loadMigrationFiles()).length;
    const pool = getPostgresPool();
    const startedAt = performance.now();
    const evidence = await buildRuntimeDatabaseReadinessEvidence(pool, expectedMigrationCount);
    const failures = evaluateRuntimeDatabaseReadinessEvidence(evidence);
    const latencyMs = Math.round(performance.now() - startedAt);
    const poolTelemetry = getPostgresPoolTelemetry(pool);
    const poolFailures = poolTelemetry.status === "saturated" ? ["database-pool-saturated"] : [];
    const allFailures = [...poolFailures, ...failures];

    return {
      details: {
        evidence,
        failures: allFailures,
        latencyMs,
        pool: poolTelemetry
      },
      name: "database",
      required: true,
      status: allFailures.length ? "fail" : "pass"
    };
  } catch (error) {
    return {
      details: {
        message: error instanceof Error ? error.message : "Database readiness failed.",
        pool: getPostgresPoolTelemetry()
      },
      name: "database",
      required: true,
      status: "fail"
    };
  }
}
