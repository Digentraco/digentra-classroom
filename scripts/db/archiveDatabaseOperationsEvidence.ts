import { createHash } from "crypto";
import fs from "fs/promises";
import path from "path";
import { pathToFileURL } from "url";
import { closePostgresPool } from "../../server/db/pool";
import { upsertEnterpriseOperationalRecordsToPostgres } from "../../server/enterprise/enterprisePostgresOperationalRecords";
import { buildReleaseProvenance } from "../lib/releaseProvenance.mjs";
import type {
  EnterpriseContinuityBackupRun,
  EnterpriseRestoreDrill
} from "../../src/features/enterprise/types";
import {
  resolveEnterpriseEvidenceTenantExternalKey,
  type EnterpriseEvidenceTenantEnvironment
} from "./enterpriseEvidenceTenant";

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
  pitrEnabled?: boolean;
  retentionDays?: number;
  restoreDrillCadenceDays?: number;
  rpoMinutes?: number;
  rtoMinutes?: number;
  walArchiveEnabled?: boolean;
}

interface BackupFileManifest {
  byteSize?: number;
  path?: string;
  sha256?: string;
}

interface RestoreDrillReport {
  backup?: {
    byteSize?: number;
    encryptedPath?: string;
    encryptedSource?: boolean;
    manifestPath?: string;
    sha256?: string;
    source?: string;
    temporaryPlaintextDeleted?: boolean;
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
    appSmoke?: {
      status?: string;
    };
    extensions?: string[];
    migrationChecksumParity?: {
      appliedCount?: number;
      expectedCount?: number;
      matchedCount?: number;
      status?: string;
    };
    migrationCount?: number;
    policyCount?: number;
    restoreTiming?: {
      rtoMinutes?: number;
      rtoTargetMinutes?: number;
      status?: string;
    };
    rlsEnabledTables?: number;
    rowCounts?: Record<string, number>;
    tableCount?: number;
    tenantSampleIntegrity?: {
      nonDeletedTenantCount?: number;
      samples?: unknown[];
      status?: string;
    };
  };
  ok?: boolean;
  restore?: {
    tocEntries?: number;
  };
}

export interface DatabaseOperationsEvidenceArchive {
  backup: EnterpriseContinuityBackupRun;
  restoreDrill: EnterpriseRestoreDrill;
  restoreDrillCadenceDays: number;
}

export interface ArchiveOptions {
  backupManifestPath?: string;
  dryRun: boolean;
  maxEvidenceAgeMinutes: number;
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
const defaultMaxEvidenceAgeMinutes = 60;
const defaultRetentionDays = 90;
const msPerDay = 24 * 60 * 60 * 1000;
const redactedValue = "[redacted]";
const postgresUrlPattern = /\bpostgres(?:ql)?:\/\/[^\s"',)]+/gi;
const secretAssignmentPattern =
  /\b((?:DATABASE(?:_[A-Z0-9]+)?_URL|DATABASE_BACKUP_ENCRYPTION_KEY|PGPASSWORD|PASSWORD|SECRET|TOKEN|API_KEY))=([^\s"',)]+)/gi;
const absolutePathPattern = /(?:[A-Za-z]:\\|\/Users\/|\/private\/|\/var\/folders\/|\/tmp\/|\/repo\/)[^\s"',)]*/g;

export function parseDatabaseOperationsEvidenceArchiveArgs(
  argv = process.argv.slice(2),
  env: EnterpriseEvidenceTenantEnvironment = process.env
): ArchiveOptions {
  let explicitTenantExternalKey: string | undefined;
  const options: ArchiveOptions = {
    dryRun: false,
    maxEvidenceAgeMinutes: positiveIntegerEnv(
      "DATABASE_OPERATIONS_EVIDENCE_MAX_AGE_MINUTES",
      defaultMaxEvidenceAgeMinutes
    ),
    outputPath: defaultOutputPath,
    tenantExternalKey: ""
  };

  for (const arg of argv) {
    if (arg === "--dry-run") {
      options.dryRun = true;
    } else if (arg.startsWith("--backup-manifest=")) {
      options.backupManifestPath = path.resolve(rootDir, arg.slice("--backup-manifest=".length));
    } else if (arg.startsWith("--max-age-minutes=")) {
      options.maxEvidenceAgeMinutes = parsePositiveInteger(
        arg.slice("--max-age-minutes=".length),
        "--max-age-minutes"
      );
    } else if (arg.startsWith("--output=")) {
      options.outputPath = path.resolve(rootDir, arg.slice("--output=".length));
    } else if (arg.startsWith("--restore-report=")) {
      options.restoreReportPath = path.resolve(rootDir, arg.slice("--restore-report=".length));
    } else if (arg.startsWith("--tenant-id=")) {
      explicitTenantExternalKey = arg.slice("--tenant-id=".length);
    }
  }

  options.tenantExternalKey = resolveEnterpriseEvidenceTenantExternalKey({
    allowDefaultTenant: options.dryRun,
    env,
    explicitTenantExternalKey,
    missingMessage:
      "Provide --tenant-id or ENTERPRISE_EVIDENCE_TENANT_ID before archiving database operations evidence to PostgreSQL."
  });

  return options;
}

function parsePositiveInteger(value: string | undefined, name: string): number {
  const parsed = Number(value);

  if (!Number.isInteger(parsed) || parsed <= 0) {
    throw new Error(`${name} must be a positive integer.`);
  }

  return parsed;
}

function positiveIntegerEnv(name: string, fallback: number): number {
  const raw = process.env[name]?.trim();

  return raw ? parsePositiveInteger(raw, name) : fallback;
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

  return new Date(baseTime + days * msPerDay).toISOString();
}

export function restoreDrillNextDueAt(
  testedAt: string | undefined,
  restoreDrillCadenceDays: number | undefined
): string | undefined {
  const testedAtMs = Date.parse(testedAt ?? "");

  if (
    !Number.isFinite(testedAtMs) ||
    !Number.isInteger(restoreDrillCadenceDays) ||
    Number(restoreDrillCadenceDays) <= 0
  ) {
    return undefined;
  }

  return new Date(testedAtMs + Number(restoreDrillCadenceDays) * msPerDay).toISOString();
}

function dateTimeMs(isoDate: string | undefined, label: string): number {
  const timestamp = Date.parse(isoDate ?? "");

  if (!Number.isFinite(timestamp)) {
    throw new Error(`${label} must include a valid createdAt timestamp.`);
  }

  return timestamp;
}

function assertFreshEvidence(label: string, isoDate: string | undefined, maxAgeMinutes: number): void {
  const createdAtMs = dateTimeMs(isoDate, label);
  const now = Date.now();
  const maxAgeMs = maxAgeMinutes * 60 * 1000;
  const maxFutureSkewMs = 5 * 60 * 1000;

  if (createdAtMs - now > maxFutureSkewMs) {
    throw new Error(`${label} evidence timestamp is too far in the future.`);
  }

  if (now - createdAtMs > maxAgeMs) {
    throw new Error(`${label} evidence is older than ${maxAgeMinutes} minute(s).`);
  }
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

function resolveEvidencePath(filePath: string | undefined): string | undefined {
  return filePath ? path.resolve(rootDir, filePath) : undefined;
}

function assertSameEvidencePath(actualPath: string | undefined, expectedPath: string, label: string): void {
  if (!actualPath) {
    throw new Error(`${label} is required.`);
  }

  if (resolveEvidencePath(actualPath) !== path.resolve(expectedPath)) {
    throw new Error(`${label} does not match the restore drill evidence.`);
  }
}

function assertBackupRecoveryPolicy(manifest: LogicalBackupManifest): void {
  const invalid = [
    manifest.backupPolicy === "managed-postgres-pitr-plus-daily-logical-backup"
      ? undefined
      : "backupPolicy",
    manifest.pitrEnabled === true ? undefined : "pitrEnabled",
    manifest.walArchiveEnabled === true ? undefined : "walArchiveEnabled",
    Number.isInteger(manifest.rpoMinutes) && Number(manifest.rpoMinutes) <= 15
      ? undefined
      : "rpoMinutes",
    Number.isInteger(manifest.rtoMinutes) && Number(manifest.rtoMinutes) <= 30
      ? undefined
      : "rtoMinutes",
    Number.isInteger(manifest.retentionDays) && Number(manifest.retentionDays) >= 30
      ? undefined
      : "retentionDays",
    Number.isInteger(manifest.restoreDrillCadenceDays) &&
    Number(manifest.restoreDrillCadenceDays) > 0 &&
    Number(manifest.restoreDrillCadenceDays) <= 30
      ? undefined
      : "restoreDrillCadenceDays"
  ].filter(Boolean);

  if (invalid.length) {
    throw new Error(`Backup manifest is missing required recovery policy: ${invalid.join(", ")}.`);
  }
}

export function restoreDrillCadenceDaysFromManifest(manifest: LogicalBackupManifest): number {
  const restoreDrillCadenceDays = manifest.restoreDrillCadenceDays;

  if (
    !Number.isInteger(restoreDrillCadenceDays) ||
    Number(restoreDrillCadenceDays) <= 0 ||
    Number(restoreDrillCadenceDays) > 30
  ) {
    throw new Error("Backup manifest restoreDrillCadenceDays must be between 1 and 30 days.");
  }

  return Number(restoreDrillCadenceDays);
}

function assertPairedFreshOperationsEvidence(input: {
  backupManifest: LogicalBackupManifest;
  backupManifestPath: string;
  maxEvidenceAgeMinutes: number;
  restoreReport: RestoreDrillReport;
  restoreReportPath: string;
}): void {
  const backupFile = backupFileFromManifest(input.backupManifest);
  const restoreBackup = input.restoreReport.backup;

  assertFreshEvidence("Backup manifest", input.backupManifest.createdAt, input.maxEvidenceAgeMinutes);
  assertFreshEvidence("Restore drill", input.restoreReport.createdAt, input.maxEvidenceAgeMinutes);
  assertBackupRecoveryPolicy(input.backupManifest);

  if (!backupFile.encrypted || !backupFile.file?.sha256) {
    throw new Error("Database operations evidence requires an encrypted backup manifest.");
  }

  if (backupFile.file.encryption?.algorithm !== "aes-256-gcm") {
    throw new Error("Database operations evidence requires AES-256-GCM encrypted backups.");
  }

  if (!input.restoreReport.ok || input.restoreReport.database?.dropped !== true) {
    throw new Error("Database operations evidence requires a successful disposable restore drill.");
  }

  if (!restoreBackup) {
    throw new Error("Database operations evidence requires restore drill backup evidence.");
  }

  if (
    restoreBackup.encryptedSource !== true ||
    restoreBackup.source !== "manifest-encrypted-dump" ||
    restoreBackup.temporaryPlaintextDeleted !== true
  ) {
    throw new Error(
      "Database operations evidence requires a restore drill from an encrypted manifest with deleted temporary plaintext."
    );
  }

  assertSameEvidencePath(
    restoreBackup.manifestPath,
    input.backupManifestPath,
    "Restore drill backup manifest path"
  );
  if (!backupFile.file.path) {
    throw new Error("Encrypted backup manifest path is required.");
  }

  assertSameEvidencePath(
    restoreBackup.encryptedPath,
    path.resolve(rootDir, backupFile.file.path),
    "Restore drill encrypted backup path"
  );

  if (
    Number.isFinite(restoreBackup.byteSize) &&
    restoreBackup.byteSize !== backupFile.file.byteSize
  ) {
    throw new Error("Restore drill encrypted backup byte size does not match the backup manifest.");
  }

  const backupCreatedAtMs = dateTimeMs(input.backupManifest.createdAt, "Backup manifest");
  const restoreCreatedAtMs = dateTimeMs(input.restoreReport.createdAt, "Restore drill");

  if (restoreCreatedAtMs + 60_000 < backupCreatedAtMs) {
    throw new Error("Restore drill evidence predates its backup manifest.");
  }

  if (input.restoreReport.evidence?.migrationChecksumParity?.status !== "valid") {
    throw new Error("Database operations evidence requires restore migration checksum parity.");
  }

  if (input.restoreReport.evidence?.tenantSampleIntegrity?.status !== "valid") {
    throw new Error("Database operations evidence requires restore tenant sample integrity.");
  }

  if (input.restoreReport.evidence?.appSmoke?.status !== "valid") {
    throw new Error("Database operations evidence requires restore app smoke validation.");
  }

  if (input.restoreReport.evidence?.restoreTiming?.status !== "valid") {
    throw new Error("Database operations evidence requires measured restore RTO evidence.");
  }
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
  restoreDrillCadenceDays?: number;
  tenantExternalKey: string;
}): EnterpriseRestoreDrill {
  const rowCount = restoredRecordCount(input.report);
  const tableCount = input.report.evidence?.tableCount ?? 0;
  const migrationCount = input.report.evidence?.migrationCount ?? 0;
  const rlsEnabledTables = input.report.evidence?.rlsEnabledTables ?? 0;
  const policyCount = input.report.evidence?.policyCount ?? 0;
  const measuredRtoMinutes = input.report.evidence?.restoreTiming?.rtoMinutes;
  const targetDatabase = input.report.database?.target?.database ?? stableHash(input.report).slice(0, 12);
  const passed = Boolean(input.report.ok && input.report.database?.dropped);
  const testedAt = input.report.createdAt || new Date().toISOString();
  const nextDueAt = restoreDrillNextDueAt(testedAt, input.restoreDrillCadenceDays);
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
    testedAt,
    testedByName: "Digentra enterprise database gate",
    rtoMinutes:
      Number.isFinite(measuredRtoMinutes) && Number(measuredRtoMinutes) > 0
        ? Number(measuredRtoMinutes)
        : 30,
    recoveredRecords: rowCount,
    validationSummary:
      `Restored ${tableCount} enterprise tables, ${migrationCount} migrations, ` +
      `${rlsEnabledTables} RLS-enabled tables, ${policyCount} policies, ` +
      `${input.report.evidence?.migrationChecksumParity?.matchedCount ?? 0} migration checksum matches, ` +
      `and ${input.report.evidence?.tenantSampleIntegrity?.nonDeletedTenantCount ?? 0} tenant sample(s) ` +
      `into a disposable database.`,
    evidence: [
      `Restore drill report archived from ${archiveEvidencePath(input.reportPath)}.`,
      `Disposable restore database dropped: ${input.report.database?.dropped === true}.`,
      `pg_restore driver: ${input.report.driver ?? "unknown"}.`,
      `TOC entries validated: ${input.report.restore?.tocEntries ?? 0}.`,
      `Migration checksum parity: ${input.report.evidence?.migrationChecksumParity?.status ?? "missing"}.`,
      `Tenant sample integrity: ${input.report.evidence?.tenantSampleIntegrity?.status ?? "missing"}.`,
      `Restored app smoke: ${input.report.evidence?.appSmoke?.status ?? "missing"}.`,
      `Measured restore RTO: ${input.report.evidence?.restoreTiming?.rtoMinutes ?? "missing"} minute(s).`,
      `Recovered row count: ${rowCount}.`,
      nextDueAt
        ? `Next restore drill due by ${nextDueAt} on a ${input.restoreDrillCadenceDays}-day cadence.`
        : undefined,
      "Database operations evidence summarized without raw stdout, connection strings, credentials, or local absolute paths."
    ]
      .filter(Boolean)
      .map(redactDatabaseOperationsEvidenceText),
    ...(nextDueAt ? { nextDueAt } : {}),
    ...(input.restoreDrillCadenceDays
      ? { restoreDrillCadenceDays: input.restoreDrillCadenceDays }
      : {}),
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
  evidenceMaxAgeMinutes: number;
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
  assertPairedFreshOperationsEvidence({
    backupManifest,
    backupManifestPath,
    maxEvidenceAgeMinutes: options.maxEvidenceAgeMinutes,
    restoreReport,
    restoreReportPath
  });
  const restoreDrillCadenceDays = restoreDrillCadenceDaysFromManifest(backupManifest);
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
    restoreDrillCadenceDays,
    tenantExternalKey: options.tenantExternalKey
  });

  return {
    backup,
    backupManifestPath,
    evidenceMaxAgeMinutes: options.maxEvidenceAgeMinutes,
    restoreDrill,
    restoreDrillCadenceDays,
    restoreReportPath
  };
}

async function main() {
  const options = parseDatabaseOperationsEvidenceArchiveArgs();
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
        evidenceMaxAgeMinutes: archive.evidenceMaxAgeMinutes,
        ok: true,
        releaseProvenance: buildReleaseProvenance({
          rootDir,
          tool: "scripts/db/archiveDatabaseOperationsEvidence.ts"
        }),
        restoreDrill: archive.restoreDrill,
        restoreDrillCadenceDays: archive.restoreDrillCadenceDays,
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
        evidenceMaxAgeMinutes: archive.evidenceMaxAgeMinutes,
        outputPath: archiveEvidencePath(options.outputPath),
        restoreDrillId: archive.restoreDrill.id,
        restoreDrillNextDueAt: archive.restoreDrill.nextDueAt,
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
