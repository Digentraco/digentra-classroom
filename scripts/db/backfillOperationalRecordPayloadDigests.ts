import fs from "fs/promises";
import path from "path";
import { pathToFileURL } from "url";
import type { PoolClient } from "pg";
import { loadDatabaseRuntimeConfig } from "../../server/db/config";
import { closePostgresPool, createPostgresPool, getPostgresPool } from "../../server/db/pool";
import {
  operationalRecordPayloadDigest,
  operationalRecordPayloadIntegrityVersion
} from "../../server/enterprise/enterprisePostgresOperationalRecords";

interface BackfillOptions {
  apply: boolean;
  batchSize: number;
  limit?: number;
  outputPath: string;
  tenantExternalKey?: string;
}

interface TenantRow {
  external_key: string;
  id: string;
}

interface PendingOperationalRecordRow {
  external_key: string;
  id: string;
  payload: unknown;
  payload_integrity_version: string | null;
  payload_sha256: string | null;
  record_type: string;
}

interface CoverageRow {
  bad_version_count: string;
  missing_digest_count: string;
  total_count: string;
}

interface RecordTypeCoverageRow {
  missing_digest_count: string;
  record_type: string;
  total_count: string;
}

export interface OperationalRecordPayloadDigestBackfillReport {
  apply: boolean;
  batchSize: number;
  digestMismatchAfter: number;
  digestMismatchBefore: number;
  generatedAt: string;
  limit?: number;
  missingDigestAfter: number;
  missingDigestBefore: number;
  missingVersionAfter: number;
  missingVersionBefore: number;
  ok: boolean;
  recordTypesBefore: Record<string, { missingDigest: number; total: number }>;
  tenantCount: number;
  totalRecords: number;
  updated: number;
}

const rootDir = process.cwd();
const defaultBatchSize = 250;
const defaultOutputPath = path.join(
  rootDir,
  "work",
  "operational-record-payload-digest-backfill-report.json"
);

function positiveInteger(value: string, optionName: string): number {
  const parsed = Number(value);

  if (!Number.isInteger(parsed) || parsed < 1) {
    throw new Error(`${optionName} must be a positive integer.`);
  }

  return parsed;
}

export function parseOperationalRecordPayloadDigestBackfillArgs(
  argv = process.argv.slice(2)
): BackfillOptions {
  const options: BackfillOptions = {
    apply: false,
    batchSize: defaultBatchSize,
    outputPath: defaultOutputPath
  };

  for (const arg of argv) {
    if (arg === "--apply") {
      options.apply = true;
    } else if (arg === "--dry-run") {
      options.apply = false;
    } else if (arg.startsWith("--batch-size=")) {
      options.batchSize = positiveInteger(arg.slice("--batch-size=".length), "--batch-size");
    } else if (arg.startsWith("--limit=")) {
      options.limit = positiveInteger(arg.slice("--limit=".length), "--limit");
    } else if (arg.startsWith("--output=")) {
      options.outputPath = path.resolve(rootDir, arg.slice("--output=".length));
    } else if (arg.startsWith("--tenant-id=")) {
      options.tenantExternalKey = arg.slice("--tenant-id=".length).trim();
    }
  }

  return options;
}

function createBackupPool() {
  const backupUrl = process.env.DATABASE_BACKUP_URL?.trim() || process.env.DATABASE_URL?.trim();

  return createPostgresPool(
    loadDatabaseRuntimeConfig({
      ...process.env,
      DATABASE_URL: backupUrl,
      DB_APPLICATION_NAME: process.env.DB_APPLICATION_NAME?.trim()
        ? `${process.env.DB_APPLICATION_NAME.trim()}-payload-backfill-inventory`
        : "digentra-classroom-payload-backfill-inventory"
    })
  );
}

function coverageFromRow(row: CoverageRow | undefined) {
  return {
    badVersion: Number.parseInt(row?.bad_version_count ?? "0", 10) || 0,
    missingDigest: Number.parseInt(row?.missing_digest_count ?? "0", 10) || 0,
    total: Number.parseInt(row?.total_count ?? "0", 10) || 0
  };
}

function recordTypeCoverageFromRows(
  rows: RecordTypeCoverageRow[]
): Record<string, { missingDigest: number; total: number }> {
  return Object.fromEntries(
    rows.map((row) => [
      row.record_type,
      {
        missingDigest: Number.parseInt(row.missing_digest_count, 10) || 0,
        total: Number.parseInt(row.total_count, 10) || 0
      }
    ])
  );
}

async function resolveTenants(
  client: PoolClient,
  tenantExternalKey?: string
): Promise<TenantRow[]> {
  const result = await client.query<TenantRow>(
    `
      SELECT id, external_key
      FROM enterprise_tenants
      WHERE deleted_at IS NULL
        AND ($1::TEXT IS NULL OR external_key = $1)
      ORDER BY external_key ASC
    `,
    [tenantExternalKey ?? null]
  );

  if (!result.rows.length) {
    throw new Error(
      tenantExternalKey
        ? `No tenant ${tenantExternalKey} was visible to the payload digest inventory connection.`
        : "No tenants were visible to the payload digest inventory connection."
    );
  }

  return result.rows;
}

async function readCoverage(client: PoolClient) {
  const coverageResult = await client.query<CoverageRow>(
    `
      SELECT
        COUNT(*)::TEXT AS total_count,
        COUNT(*) FILTER (WHERE payload_sha256 IS NULL)::TEXT AS missing_digest_count,
        COUNT(*) FILTER (
          WHERE payload_integrity_version IS DISTINCT FROM $1
        )::TEXT AS bad_version_count
      FROM enterprise_operational_records
    `,
    [operationalRecordPayloadIntegrityVersion]
  );
  const recordTypeResult = await client.query<RecordTypeCoverageRow>(
    `
      SELECT
        record_type,
        COUNT(*)::TEXT AS total_count,
        COUNT(*) FILTER (WHERE payload_sha256 IS NULL)::TEXT AS missing_digest_count
      FROM enterprise_operational_records
      GROUP BY record_type
      ORDER BY COUNT(*) FILTER (WHERE payload_sha256 IS NULL) DESC, record_type ASC
    `
  );

  return {
    coverage: coverageFromRow(coverageResult.rows[0]),
    recordTypes: recordTypeCoverageFromRows(recordTypeResult.rows)
  };
}

function mergeRecordTypeCoverage(
  target: Record<string, { missingDigest: number; total: number }>,
  source: Record<string, { missingDigest: number; total: number }>
) {
  for (const [recordType, coverage] of Object.entries(source)) {
    target[recordType] ??= { missingDigest: 0, total: 0 };
    target[recordType].missingDigest += coverage.missingDigest;
    target[recordType].total += coverage.total;
  }
}

async function readTenantCoverage(client: PoolClient, tenants: TenantRow[]) {
  const recordTypes: Record<string, { missingDigest: number; total: number }> = {};
  let badVersion = 0;
  let missingDigest = 0;
  let total = 0;

  for (const tenant of tenants) {
    await client.query("SELECT set_config('app.tenant_id', $1, false)", [tenant.id]);
    const tenantCoverage = await readCoverage(client);

    badVersion += tenantCoverage.coverage.badVersion;
    missingDigest += tenantCoverage.coverage.missingDigest;
    total += tenantCoverage.coverage.total;
    mergeRecordTypeCoverage(recordTypes, tenantCoverage.recordTypes);
  }

  return {
    coverage: { badVersion, missingDigest, total },
    recordTypes
  };
}

async function readPendingRecords(
  client: PoolClient,
  batchSize: number,
  tenantId: string
): Promise<PendingOperationalRecordRow[]> {
  const result = await client.query<PendingOperationalRecordRow>(
    `
      SELECT id, external_key, record_type, payload, payload_sha256, payload_integrity_version
      FROM enterprise_operational_records
      WHERE tenant_id = $1
        AND deleted_at IS NULL
      ORDER BY updated_at ASC, id ASC
    `,
    [tenantId]
  );

  return result.rows
    .filter(
      (row) =>
        row.payload_sha256 !== operationalRecordPayloadDigest(row.payload) ||
        row.payload_integrity_version !== operationalRecordPayloadIntegrityVersion
    )
    .slice(0, batchSize);
}

async function applyDigestBatch(
  client: PoolClient,
  rows: PendingOperationalRecordRow[],
  tenantId: string
): Promise<number> {
  let updated = 0;

  for (const row of rows) {
    const result = await client.query(
      `
        UPDATE enterprise_operational_records
        SET payload_sha256 = $2,
            payload_integrity_version = $3,
            updated_at = now()
        WHERE id = $1
          AND tenant_id = $4
          AND (
            payload_sha256 IS DISTINCT FROM $2
            OR payload_integrity_version IS DISTINCT FROM $3
          )
      `,
      [
        row.id,
        operationalRecordPayloadDigest(row.payload),
        operationalRecordPayloadIntegrityVersion,
        tenantId
      ]
    );

    updated += result.rowCount ?? 0;
  }

  return updated;
}

async function countDigestMismatches(client: PoolClient, tenants: TenantRow[]): Promise<number> {
  let mismatches = 0;

  for (const tenant of tenants) {
    await client.query("SELECT set_config('app.tenant_id', $1, false)", [tenant.id]);
    const result = await client.query<PendingOperationalRecordRow>(
      `
        SELECT id, external_key, record_type, payload, payload_sha256, payload_integrity_version
        FROM enterprise_operational_records
        WHERE tenant_id = $1
          AND deleted_at IS NULL
      `,
      [tenant.id]
    );

    mismatches += result.rows.filter(
      (row) =>
        row.payload_sha256 !== operationalRecordPayloadDigest(row.payload) ||
        row.payload_integrity_version !== operationalRecordPayloadIntegrityVersion
    ).length;
  }

  return mismatches;
}

export async function backfillOperationalRecordPayloadDigests(
  options: BackfillOptions
): Promise<OperationalRecordPayloadDigestBackfillReport> {
  const backupPool = createBackupPool();
  const backupClient = await backupPool.connect();
  const client = await getPostgresPool().connect();

  try {
    const tenants = await resolveTenants(backupClient, options.tenantExternalKey);
    const before = await readTenantCoverage(client, tenants);
    const digestMismatchBefore = await countDigestMismatches(client, tenants);
    const targetRecordCount =
      before.coverage.missingDigest + before.coverage.badVersion + digestMismatchBefore;
    let updated = 0;

    for (const tenant of tenants) {
      await client.query("SELECT set_config('app.tenant_id', $1, false)", [tenant.id]);

      while (options.apply && updated < targetRecordCount) {
        const remainingLimit =
          options.limit === undefined ? options.batchSize : Math.max(options.limit - updated, 0);

        if (remainingLimit === 0) {
          break;
        }

        await client.query("BEGIN");

        try {
          await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenant.id]);
          const pendingRows = await readPendingRecords(
            client,
            Math.min(options.batchSize, remainingLimit),
            tenant.id
          );

          if (!pendingRows.length) {
            await client.query("COMMIT");
            break;
          }

          updated += await applyDigestBatch(client, pendingRows, tenant.id);
          await client.query("COMMIT");
        } catch (error) {
          await client.query("ROLLBACK");
          throw error;
        }
      }
    }

    const after = await readTenantCoverage(client, tenants);
    const digestMismatchAfter = await countDigestMismatches(client, tenants);

    return {
      apply: options.apply,
      batchSize: options.batchSize,
      digestMismatchAfter,
      digestMismatchBefore,
      generatedAt: new Date().toISOString(),
      limit: options.limit,
      missingDigestAfter: after.coverage.missingDigest,
      missingDigestBefore: before.coverage.missingDigest,
      missingVersionAfter: after.coverage.badVersion,
      missingVersionBefore: before.coverage.badVersion,
      ok:
        before.coverage.badVersion === 0 &&
        after.coverage.badVersion === 0 &&
        (!options.apply ||
          (after.coverage.missingDigest === 0 && digestMismatchAfter === 0)),
      recordTypesBefore: before.recordTypes,
      tenantCount: tenants.length,
      totalRecords: after.coverage.total,
      updated
    };
  } finally {
    backupClient.release();
    await backupPool.end();
    await client.query("SELECT set_config('app.tenant_id', '', false)").catch(() => undefined);
    client.release();
  }
}

async function main() {
  const options = parseOperationalRecordPayloadDigestBackfillArgs();
  const report = await backfillOperationalRecordPayloadDigests(options);

  await closePostgresPool();
  await fs.mkdir(path.dirname(options.outputPath), { recursive: true });
  await fs.writeFile(options.outputPath, `${JSON.stringify(report, null, 2)}\n`, "utf8");
  console.log(
    JSON.stringify(
      {
        apply: report.apply,
        missingDigestAfter: report.missingDigestAfter,
        missingDigestBefore: report.missingDigestBefore,
        ok: report.ok,
        outputPath: options.outputPath,
        tenantCount: report.tenantCount,
        totalRecords: report.totalRecords,
        updated: report.updated
      },
      null,
      2
    )
  );

  if (!report.ok) {
    process.exitCode = 1;
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  main().catch(async (error) => {
    await closePostgresPool();
    console.error(error);
    process.exitCode = 1;
  });
}
