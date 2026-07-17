import fs from "fs/promises";
import path from "path";
import { pathToFileURL } from "url";
import type { PoolClient } from "pg";
import { closePostgresPool, getPostgresPool } from "../../server/db/pool";
import { resolveEnterpriseEvidenceTenantExternalKey } from "./enterpriseEvidenceTenant";

interface TenantRow {
  external_key: string;
  id: string;
}

interface StatusCountRow {
  deleted_count: string;
  status: string;
}

interface RecoveryCountRow {
  recovery_count: string;
}

export interface PruneApiIdempotencyOptions {
  allTenants: boolean;
  apply: boolean;
  batchSize: number;
  outputPath: string;
  retentionDays: number;
  tenantExternalKey?: string;
}

export interface TenantPruneSummary {
  clearedRecoveryCredentials: number;
  deleted: number;
  deletedByStatus: Record<string, number>;
  expiredRecoveryCredentials: number;
  tenantExternalKey: string;
  tenantId: string;
}

export interface PruneApiIdempotencyReport {
  apply: boolean;
  batchSize: number;
  generatedAt: string;
  ok: boolean;
  retentionDays: number;
  tenants: TenantPruneSummary[];
  totalClearedRecoveryCredentials: number;
  totalDeleted: number;
}

const rootDir = process.cwd();
const defaultBatchSize = 500;
const defaultOutputPath = path.join(rootDir, "work", "api-idempotency-prune-report.json");
const defaultRetentionDays = 30;

function positiveInteger(value: string, optionName: string): number {
  const parsed = Number(value);

  if (!Number.isInteger(parsed) || parsed < 1) {
    throw new Error(`${optionName} must be a positive integer.`);
  }

  return parsed;
}

export function parsePruneApiIdempotencyArgs(
  argv = process.argv.slice(2),
  env: Partial<NodeJS.ProcessEnv> = process.env
): PruneApiIdempotencyOptions {
  let explicitTenantExternalKey: string | undefined;
  const options: PruneApiIdempotencyOptions = {
    allTenants: false,
    apply: false,
    batchSize: defaultBatchSize,
    outputPath: defaultOutputPath,
    retentionDays: defaultRetentionDays
  };

  for (const arg of argv) {
    if (arg === "--all-tenants") {
      options.allTenants = true;
    } else if (arg === "--apply") {
      options.apply = true;
    } else if (arg === "--dry-run") {
      options.apply = false;
    } else if (arg.startsWith("--batch-size=")) {
      options.batchSize = positiveInteger(arg.slice("--batch-size=".length), "--batch-size");
    } else if (arg.startsWith("--output=")) {
      options.outputPath = path.resolve(rootDir, arg.slice("--output=".length));
    } else if (arg.startsWith("--retention-days=")) {
      options.retentionDays = positiveInteger(arg.slice("--retention-days=".length), "--retention-days");
    } else if (arg.startsWith("--tenant-id=")) {
      explicitTenantExternalKey = arg.slice("--tenant-id=".length);
    }
  }

  if (options.allTenants && explicitTenantExternalKey?.trim()) {
    throw new Error("Use either --tenant-id or --all-tenants, not both.");
  }

  if (!options.allTenants) {
    options.tenantExternalKey = resolveEnterpriseEvidenceTenantExternalKey({
      env,
      explicitTenantExternalKey,
      missingMessage:
        "Provide --tenant-id or --all-tenants for API idempotency pruning. Server-side ENTERPRISE_EVIDENCE_TENANT_ID is also accepted."
    });
  }

  return options;
}

export function summarizeStatusCounts(rows: StatusCountRow[]): Record<string, number> {
  return Object.fromEntries(
    rows.map((row) => [row.status, Number.parseInt(row.deleted_count, 10) || 0])
  );
}

export async function countExpiredInvitationRecoveryCredentials(
  client: PoolClient,
  tenantId: string
): Promise<number> {
  const result = await client.query<RecoveryCountRow>(
    `
      SELECT count(*)::text AS recovery_count
      FROM enterprise_api_idempotency_keys
      WHERE tenant_id = $1
        AND recovery_ciphertext IS NOT NULL
        AND recovery_expires_at IS NOT NULL
        AND recovery_expires_at <= now()
    `,
    [tenantId]
  );

  return Number.parseInt(result.rows[0]?.recovery_count ?? "0", 10) || 0;
}

export async function clearExpiredInvitationRecoveryCredentials(
  client: PoolClient,
  tenantId: string,
  batchSize: number
): Promise<number> {
  const result = await client.query<RecoveryCountRow>(
    `
      WITH expired_recovery AS (
        SELECT id
        FROM enterprise_api_idempotency_keys
        WHERE tenant_id = $1
          AND recovery_ciphertext IS NOT NULL
          AND recovery_expires_at IS NOT NULL
          AND recovery_expires_at <= now()
        ORDER BY recovery_expires_at ASC, id ASC
        LIMIT $2
        FOR UPDATE SKIP LOCKED
      ),
      cleared AS (
        UPDATE enterprise_api_idempotency_keys keys
        SET recovery_ciphertext = NULL,
            recovery_purpose = NULL,
            recovery_expires_at = NULL,
            updated_at = now()
        FROM expired_recovery
        WHERE keys.id = expired_recovery.id
          AND keys.tenant_id = $1
        RETURNING keys.id
      )
      SELECT count(*)::text AS recovery_count
      FROM cleared
    `,
    [tenantId, batchSize]
  );

  return Number.parseInt(result.rows[0]?.recovery_count ?? "0", 10) || 0;
}

async function resolveTenants(
  client: PoolClient,
  options: PruneApiIdempotencyOptions
): Promise<TenantRow[]> {
  const result = await client.query<TenantRow>(
    `
      SELECT id, external_key
      FROM enterprise_tenants
      WHERE deleted_at IS NULL
        AND ($1::text IS NULL OR external_key = $1)
      ORDER BY external_key ASC
    `,
    [options.allTenants ? null : options.tenantExternalKey ?? null]
  );

  if (!result.rows.length) {
    throw new Error("No tenant was found for API idempotency pruning.");
  }

  return result.rows;
}

export async function countExpiredTenantKeys(
  client: PoolClient,
  tenant: TenantRow,
  options: PruneApiIdempotencyOptions
): Promise<TenantPruneSummary> {
  await client.query("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");

  try {
    await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenant.id]);
    const result = await client.query<StatusCountRow>(
      `
        SELECT status, count(*)::text AS deleted_count
        FROM enterprise_api_idempotency_keys
        WHERE tenant_id = $1
          AND status IN ('completed', 'failed')
          AND COALESCE(expires_at, created_at + make_interval(days => $2::int)) <= now()
        GROUP BY status
      `,
      [tenant.id, options.retentionDays]
    );
    const deletedByStatus = summarizeStatusCounts(result.rows);
    const expiredRecoveryCredentials =
      await countExpiredInvitationRecoveryCredentials(client, tenant.id);
    await client.query("COMMIT");

    return {
      clearedRecoveryCredentials: 0,
      deleted: Object.values(deletedByStatus).reduce((total, count) => total + count, 0),
      deletedByStatus,
      expiredRecoveryCredentials,
      tenantExternalKey: tenant.external_key,
      tenantId: tenant.id
    };
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  }
}

async function deleteExpiredTenantKeys(
  client: PoolClient,
  tenant: TenantRow,
  options: PruneApiIdempotencyOptions
): Promise<TenantPruneSummary> {
  await client.query("BEGIN");

  try {
    await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenant.id]);
    const clearedRecoveryCredentials =
      await clearExpiredInvitationRecoveryCredentials(
        client,
        tenant.id,
        options.batchSize
      );
    const result = await client.query<StatusCountRow>(
      `
        WITH expired AS (
          SELECT id
          FROM enterprise_api_idempotency_keys
          WHERE tenant_id = $1
            AND status IN ('completed', 'failed')
            AND COALESCE(expires_at, created_at + make_interval(days => $2::int)) <= now()
          ORDER BY COALESCE(expires_at, created_at + make_interval(days => $2::int)) ASC, id ASC
          LIMIT $3
          FOR UPDATE SKIP LOCKED
        ),
        deleted AS (
          DELETE FROM enterprise_api_idempotency_keys keys
          USING expired
          WHERE keys.id = expired.id
          RETURNING keys.status
        )
        SELECT status, count(*)::text AS deleted_count
        FROM deleted
        GROUP BY status
      `,
      [tenant.id, options.retentionDays, options.batchSize]
    );
    await client.query("COMMIT");
    const deletedByStatus = summarizeStatusCounts(result.rows);

    return {
      clearedRecoveryCredentials,
      deleted: Object.values(deletedByStatus).reduce((total, count) => total + count, 0),
      deletedByStatus,
      expiredRecoveryCredentials: clearedRecoveryCredentials,
      tenantExternalKey: tenant.external_key,
      tenantId: tenant.id
    };
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  }
}

export async function pruneApiIdempotencyKeys(
  options: PruneApiIdempotencyOptions
): Promise<PruneApiIdempotencyReport> {
  const client = await getPostgresPool().connect();

  try {
    const tenants = await resolveTenants(client, options);
    const summaries: TenantPruneSummary[] = [];

    for (const tenant of tenants) {
      summaries.push(
        options.apply
          ? await deleteExpiredTenantKeys(client, tenant, options)
          : await countExpiredTenantKeys(client, tenant, options)
      );
    }

    return {
      apply: options.apply,
      batchSize: options.batchSize,
      generatedAt: new Date().toISOString(),
      ok: true,
      retentionDays: options.retentionDays,
      tenants: summaries,
      totalClearedRecoveryCredentials: summaries.reduce(
        (total, summary) => total + summary.clearedRecoveryCredentials,
        0
      ),
      totalDeleted: summaries.reduce((total, summary) => total + summary.deleted, 0)
    };
  } finally {
    client.release();
  }
}

async function main() {
  const options = parsePruneApiIdempotencyArgs();
  const report = await pruneApiIdempotencyKeys(options);

  await closePostgresPool();
  await fs.mkdir(path.dirname(options.outputPath), { recursive: true });
  await fs.writeFile(options.outputPath, `${JSON.stringify(report, null, 2)}\n`, "utf8");
  console.log(
    JSON.stringify(
      {
        ok: report.ok,
        outputPath: options.outputPath,
        totalClearedRecoveryCredentials: report.totalClearedRecoveryCredentials,
        totalDeleted: report.totalDeleted,
        tenants: report.tenants.length
      },
      null,
      2
    )
  );
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  main().catch(async (error) => {
    await closePostgresPool();
    console.error(error);
    process.exitCode = 1;
  });
}
