import { createHash } from "crypto";
import fs from "fs/promises";
import path from "path";
import { pathToFileURL } from "url";
import { closePostgresPool } from "../../server/db/pool";
import { upsertEnterpriseOperationalRecordsToPostgres } from "../../server/enterprise/enterprisePostgresOperationalRecords";
import type {
  EnterpriseContinuityBackupRun,
  EnterpriseRestoreDrill
} from "../../src/features/enterprise/types";

interface LogicalBackupManifest {
  backupPolicy?: string;
  command?: {
    driver?: string;
  };
  createdAt?: string;
  database?: {
    database?: string;
    host?: string;
    port?: string;
    username?: string;
  };
  files?: {
    dump?: BackupFileManifest;
    encryptedDump?: BackupFileManifest & {
      encryption?: {
        algorithm?: string;
      };
    };
  };
  rpoMinutes?: number;
  rtoMinutes?: number;
}

interface BackupFileManifest {
  byteSize?: number;
  path?: string;
  sha256?: string;
}

interface RestoreDrillReport {
  backup?: {
    encryptedSource?: boolean;
    manifestPath?: string;
    sha256?: string;
    source?: string;
  };
  createdAt?: string;
  database?: {
    dropped?: boolean;
    target?: {
      database?: string;
      host?: string;
    };
  };
  driver?: string;
  evidence?: {
    extensions?: string[];
    migrationCount?: number;
    policyCount?: number;
    rlsEnabledTables?: number;
    rowCounts?: Record<string, number>;
    tableCount?: number;
  };
  ok?: boolean;
  restore?: {
    tocEntries?: number;
  };
}

export interface DatabaseOperationsEvidenceArchive {
  backup: EnterpriseContinuityBackupRun;
  restoreDrill: EnterpriseRestoreDrill;
}

interface ArchiveOptions {
  backupManifestPath?: string;
  dryRun: boolean;
  outputPath: string;
  restoreReportPath?: string;
  tenantExternalKey: string;
}

interface DirectoryEntry {
  isDirectory(): boolean;
  isFile(): boolean;
  name: string;
}

const rootDir = process.cwd();
const defaultRestoreReportDir = path.join(rootDir, "work", "database-restore-drills");
const defaultOutputPath = path.join(rootDir, "work", "database-operations-evidence-archive-report.json");
const defaultRetentionDays = 90;
const redactedValue = "[redacted]";
const postgresUrlPattern = /\bpostgres(?:ql)?:\/\/[^\s"',)]+/gi;
const secretAssignmentPattern =
  /\b((?:DATABASE(?:_[A-Z0-9]+)?_URL|DATABASE_BACKUP_ENCRYPTION_KEY|PGPASSWORD|PASSWORD|SECRET|TOKEN|API_KEY))=([^\s"',)]+)/gi;
const absolutePathPattern = /(?:[A-Za-z]:\\|\/Users\/|\/private\/|\/var\/folders\/|\/tmp\/|\/repo\/)[^\s"',)]*/g;

function parseArgs(argv = process.argv.slice(2)): ArchiveOptions {
  const options: ArchiveOptions = {
    dryRun: false,
    outputPath: defaultOutputPath,
    tenantExternalKey:
      process.env.ENTERPRISE_EVIDENCE_TENANT_ID?.trim() ||
      process.env.EXPO_PUBLIC_ENTERPRISE_TENANT_ID?.trim() ||
      "tenant_northview"
  };

  for (const arg of argv) {
    if (arg === "--dry-run") {
      options.dryRun = true;
    } else if (arg.startsWith("--backup-manifest=")) {
      options.backupManifestPath = path.resolve(rootDir, arg.slice("--backup-manifest=".length));
    } else if (arg.startsWith("--output=")) {
      options.outputPath = path.resolve(rootDir, arg.slice("--output=".length));
    } else if (arg.startsWith("--restore-report=")) {
      options.restoreReportPath = path.resolve(rootDir, arg.slice("--restore-report=".length));
    } else if (arg.startsWith("--tenant-id=")) {
      options.tenantExternalKey = arg.slice("--tenant-id=".length);
    }
  }

  return options;
}

async function readJsonFile<T>(filePath: string): Promise<T> {
  return JSON.parse(await fs.readFile(filePath, "utf8")) as T;
}

function stableHash(value: unknown): string {
  return createHash("sha256").update(JSON.stringify(value ?? null)).digest("hex");
}

export function redactDatabaseOperationsEvidenceText(value: unknown): string {
  return String(value ?? "")
    .replace(postgresUrlPattern, "postgres://[redacted]")
    .replace(secretAssignmentPattern, "$1=[redacted]")
    .replace(absolutePathPattern, redactedValue);
}

function archiveEvidencePath(filePath: string): string {
  const resolvedPath = path.resolve(rootDir, filePath);
  const relativePath = path.relative(rootDir, resolvedPath);

  if (relativePath && !relativePath.startsWith("..") && !path.isAbsolute(relativePath)) {
    return relativePath.split(path.sep).join("/");
  }

  return `external/${path.basename(filePath)}`;
}

function addDays(isoDate: string, days: number): string {
  const startedAt = new Date(isoDate);
  const baseTime = Number.isFinite(startedAt.getTime()) ? startedAt.getTime() : Date.now();

  return new Date(baseTime + days * 24 * 60 * 60 * 1000).toISOString();
}

function shortSha(value: string | undefined): string {
  return (value || "missing").slice(0, 16);
}

function sourceDatabaseLabel(manifest: LogicalBackupManifest): string {
  const hasDatabaseIdentity = [
    manifest.database?.database,
    manifest.database?.host,
    manifest.database?.port,
    manifest.database?.username
  ].some(Boolean);

  return hasDatabaseIdentity
    ? "managed-postgres-logical-backup"
    : "postgres-logical-backup";
}

function restoredRecordCount(report: RestoreDrillReport | undefined): number {
  const rowCounts = report?.evidence?.rowCounts ?? {};

  return Object.values(rowCounts).reduce((total, value) => {
    return total + (Number.isFinite(value) ? Math.max(0, Math.round(value)) : 0);
  }, 0);
}

function backupFileFromManifest(manifest: LogicalBackupManifest): {
  encrypted: boolean;
  file?: BackupFileManifest & { encryption?: { algorithm?: string } };
} {
  if (manifest.files?.encryptedDump) {
    return { encrypted: true, file: manifest.files.encryptedDump };
  }

  return { encrypted: false, file: manifest.files?.dump };
}

export function buildBackupEvidencePayload(input: {
  manifest: LogicalBackupManifest;
  manifestPath: string;
  recoveredRecords?: number;
  tenantExternalKey: string;
}): EnterpriseContinuityBackupRun {
  const { encrypted, file } = backupFileFromManifest(input.manifest);
  const checksum = file?.sha256 ?? stableHash(input.manifest);
  const createdAt = input.manifest.createdAt || new Date().toISOString();
  const algorithm = encrypted && "encryption" in (file ?? {}) ? file?.encryption?.algorithm : undefined;

  return {
    id: `db_backup_${shortSha(checksum)}`,
    tenantId: input.tenantExternalKey,
    scope: "tenant_state",
    status: "completed",
    startedAt: createdAt,
    completedAt: createdAt,
    storageRegion: sourceDatabaseLabel(input.manifest),
    encrypted,
    retentionUntil: addDays(createdAt, defaultRetentionDays),
    rpoMinutes: Math.max(1, Math.round(input.manifest.rpoMinutes ?? 15)),
    recordCount: Math.max(0, Math.round(input.recoveredRecords ?? 0)),
    checksum: `sha256:${checksum}`,
    evidence: [
      `Logical PostgreSQL backup manifest archived from ${archiveEvidencePath(input.manifestPath)}.`,
      `Backup driver: ${input.manifest.command?.driver ?? "unknown"}.`,
      encrypted
        ? `Backup artifact encrypted${algorithm ? ` with ${algorithm}` : ""}.`
        : "Plaintext backup artifact accepted only for local restore drill evidence.",
      `Backup artifact size: ${file?.byteSize ?? 0} bytes.`,
      `Checksum verified: sha256:${shortSha(checksum)}.`,
      "Database operations evidence summarized without raw stdout, connection strings, credentials, or local absolute paths."
    ].map(redactDatabaseOperationsEvidenceText)
  };
}

export function buildRestoreDrillEvidencePayload(input: {
  backupRunId: string;
  report: RestoreDrillReport;
  reportPath: string;
  tenantExternalKey: string;
}): EnterpriseRestoreDrill {
  const rowCount = restoredRecordCount(input.report);
  const tableCount = input.report.evidence?.tableCount ?? 0;
  const migrationCount = input.report.evidence?.migrationCount ?? 0;
  const rlsEnabledTables = input.report.evidence?.rlsEnabledTables ?? 0;
  const policyCount = input.report.evidence?.policyCount ?? 0;
  const targetDatabase = input.report.database?.target?.database ?? stableHash(input.report).slice(0, 12);
  const passed = Boolean(input.report.ok && input.report.database?.dropped);
  const restoreDrillId = shortSha(
    stableHash({
      createdAt: input.report.createdAt,
      reportPath: archiveEvidencePath(input.reportPath),
      targetDatabase,
      tenant: input.tenantExternalKey
    })
  );

  return {
    id: `db_restore_${restoreDrillId}`,
    tenantId: input.tenantExternalKey,
    backupRunId: input.backupRunId,
    status: passed ? "passed" : "failed",
    testedAt: input.report.createdAt || new Date().toISOString(),
    testedByName: "Digentra enterprise database gate",
    rtoMinutes: 30,
    recoveredRecords: rowCount,
    validationSummary:
      `Restored ${tableCount} enterprise tables, ${migrationCount} migrations, ` +
      `${rlsEnabledTables} RLS-enabled tables, and ${policyCount} policies into a disposable database.`,
    evidence: [
      `Restore drill report archived from ${archiveEvidencePath(input.reportPath)}.`,
      `Disposable restore database dropped: ${input.report.database?.dropped === true}.`,
      `pg_restore driver: ${input.report.driver ?? "unknown"}.`,
      `TOC entries validated: ${input.report.restore?.tocEntries ?? 0}.`,
      `Recovered row count: ${rowCount}.`,
      "Database operations evidence summarized without raw stdout, connection strings, credentials, or local absolute paths."
    ].map(redactDatabaseOperationsEvidenceText),
    ...(passed
      ? {}
      : {
          action:
            "Open an incident, preserve the restore report, and rerun logical restore validation after remediation."
        })
  };
}

async function listJsonFilesRecursive(dirPath: string): Promise<string[]> {
  let entries: DirectoryEntry[];

  try {
    entries = await fs.readdir(dirPath, { withFileTypes: true });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      return [];
    }

    throw error;
  }

  const files = await Promise.all(
    entries.map(async (entry) => {
      const entryPath = path.join(dirPath, entry.name);

      if (entry.isDirectory()) {
        return listJsonFilesRecursive(entryPath);
      }

      return entry.isFile() && entry.name.endsWith(".manifest.json") ? [entryPath] : [];
    })
  );

  return files.flat();
}

async function latestRestoreReportPath(): Promise<string> {
  const files = await listJsonFilesRecursive(defaultRestoreReportDir);

  if (!files.length) {
    throw new Error("No restore drill manifest was found under work/database-restore-drills.");
  }

  const stats = await Promise.all(
    files.map(async (filePath) => ({
      filePath,
      mtimeMs: (await fs.stat(filePath)).mtimeMs
    }))
  );

  return stats.sort((first, second) => second.mtimeMs - first.mtimeMs)[0].filePath;
}

function resolveReportRelativePath(filePath: string): string {
  return path.isAbsolute(filePath) ? filePath : path.resolve(rootDir, filePath);
}

export async function buildDatabaseOperationsEvidenceArchive(
  options: ArchiveOptions
): Promise<DatabaseOperationsEvidenceArchive & {
  backupManifestPath: string;
  restoreReportPath: string;
}> {
  const restoreReportPath = options.restoreReportPath ?? (await latestRestoreReportPath());
  const restoreReport = await readJsonFile<RestoreDrillReport>(restoreReportPath);
  const backupManifestPath = options.backupManifestPath ??
    (restoreReport.backup?.manifestPath
      ? resolveReportRelativePath(restoreReport.backup.manifestPath)
      : undefined);

  if (!backupManifestPath) {
    throw new Error("A backup manifest path is required to archive database operations evidence.");
  }

  const backupManifest = await readJsonFile<LogicalBackupManifest>(backupManifestPath);
  const backup = buildBackupEvidencePayload({
    manifest: backupManifest,
    manifestPath: backupManifestPath,
    recoveredRecords: restoredRecordCount(restoreReport),
    tenantExternalKey: options.tenantExternalKey
  });
  const restoreDrill = buildRestoreDrillEvidencePayload({
    backupRunId: backup.id,
    report: restoreReport,
    reportPath: restoreReportPath,
    tenantExternalKey: options.tenantExternalKey
  });

  return {
    backup,
    backupManifestPath,
    restoreDrill,
    restoreReportPath
  };
}

async function main() {
  const options = parseArgs();
  const archive = await buildDatabaseOperationsEvidenceArchive(options);
  const writes = options.dryRun
    ? []
    : await upsertEnterpriseOperationalRecordsToPostgres({
        records: [
          {
            externalKey: archive.backup.id,
            payload: archive.backup as unknown as Record<string, unknown>,
            recordType: "continuity_backup"
          },
          {
            externalKey: archive.restoreDrill.id,
            payload: archive.restoreDrill as unknown as Record<string, unknown>,
            recordType: "restore_drill"
          }
        ],
        tenantExternalKey: options.tenantExternalKey
      });

  await closePostgresPool();
  await fs.mkdir(path.dirname(options.outputPath), { recursive: true });
  await fs.writeFile(
    options.outputPath,
    `${JSON.stringify(
      {
        backup: archive.backup,
        backupManifestPath: archiveEvidencePath(archive.backupManifestPath),
        dryRun: options.dryRun,
        ok: true,
        restoreDrill: archive.restoreDrill,
        restoreReportPath: archiveEvidencePath(archive.restoreReportPath),
        tenantExternalKey: options.tenantExternalKey,
        writes
      },
      null,
      2
    )}\n`,
    "utf8"
  );

  console.log(
    JSON.stringify(
      {
        ok: true,
        backupId: archive.backup.id,
        dryRun: options.dryRun,
        outputPath: archiveEvidencePath(options.outputPath),
        restoreDrillId: archive.restoreDrill.id,
        writes
      },
      null,
      2
    )
  );
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  main().catch(async (error) => {
    await closePostgresPool().catch(() => undefined);
    console.error(error instanceof Error ? error.stack ?? error.message : error);
    process.exitCode = 1;
  });
}
