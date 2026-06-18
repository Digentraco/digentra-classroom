import { promises as fs } from "fs";
import path from "path";
import { randomUUID } from "crypto";
import type { EnterpriseSnapshot } from "../../src/features/enterprise/types";
import type { EnterpriseStateFile } from "./enterpriseStateTypes";

const SNAPSHOT_PARTITION_FIELDS = {
  core: [
    "user",
    "branding",
    "exportPolicy",
    "launchOperationsPolicy",
    "tenant",
    "organizationUnits",
    "analytics",
    "planUsage",
    "planLimitEvents"
  ],
  people: [
    "teachers",
    "students",
    "classrooms",
    "rolePermissions",
    "accessReviews",
    "sessions",
    "invitations"
  ],
  learning: [
    "curriculumStandards",
    "assignments",
    "studentSubmissions",
    "approvals",
    "sessionPolicyExceptionApprovals",
    "aiSafetyEvaluations",
    "reviewTasks",
    "templates"
  ],
  integrations: [
    "integrations",
    "lmsSyncRuns",
    "sso",
    "ssoClaimMappings",
    "idpDirectorySyncJobs",
    "idpDirectoryEventQueue",
    "idpDirectorySyncRuns"
  ],
  readiness: [
    "implementationChecklist",
    "implementationSummary",
    "launchReadiness",
    "launchSlaDigests",
    "tenantHealth",
    "customerSuccessPlan",
    "launchWorkOrders"
  ],
  operations: [
    "serviceHealthChecks",
    "continuityBackups",
    "restoreDrills",
    "supportCases",
    "accessibilityArtifacts",
    "enterpriseIncidents",
    "adminNotifications"
  ],
  governance: [
    "securityPolicy",
    "legalDocuments",
    "dataExports",
    "reportExports",
    "retentionRuns",
    "dataSubjectRequests",
    "compliancePolicies",
    "policyDecisions",
    "policyViolations",
    "rosterImportRuns",
    "rosterSyncJobs",
    "rosterSyncRuns",
    "rosterImportIssueQueue"
  ]
} as const satisfies Record<string, readonly (keyof EnterpriseSnapshot)[]>;

type SnapshotPartitionName = keyof typeof SNAPSHOT_PARTITION_FIELDS;
type SnapshotPartitionPaths = Record<SnapshotPartitionName, string>;
type SnapshotPartitionValues = Record<SnapshotPartitionName, Partial<EnterpriseSnapshot>>;

export interface EnterpriseSnapshotPartitionCoverage {
  coveredFields: string[];
  duplicateFields: string[];
  missingFields: string[];
  unexpectedFields: string[];
}

interface PartitionedEnterpriseStateManifest {
  schemaVersion: 1;
  storage: "partitioned";
  storageVersion?: 2;
  updatedAt: string;
  writeId?: string;
  parts: {
    snapshot: string | SnapshotPartitionPaths;
    auditLog: string;
  };
}

const RETAIN_LATEST_STATE_RELEASES = 3;
const STATE_RELEASE_WRITE_ID_PATTERN = /(?:^|[/\\])releases[/\\](write_[^/\\]+)/;
const BACKWARD_COMPATIBLE_SNAPSHOT_FIELD_DEFAULTS = {
  sessionPolicyExceptionApprovals: [] as EnterpriseSnapshot["sessionPolicyExceptionApprovals"]
} satisfies Partial<EnterpriseSnapshot>;

const SNAPSHOT_PARTITION_FIELD_COUNTS = Object.values(SNAPSHOT_PARTITION_FIELDS)
  .flat()
  .reduce((counts, field) => {
    counts.set(field, (counts.get(field) ?? 0) + 1);
    return counts;
  }, new Map<keyof EnterpriseSnapshot, number>());

export interface EnterpriseStateDiskRead {
  state: EnterpriseStateFile;
  storage: EnterpriseStateStorageMetadata;
  mtimeMs: number;
}

export type EnterpriseStateStorageFormat = "full" | "partitioned_legacy" | "partitioned_v2";

export interface EnterpriseStateStorageMetadata {
  current: boolean;
  format: EnterpriseStateStorageFormat;
  writeId?: string;
}

export interface EnterpriseStateReleaseCleanupResult {
  protectedWriteIds: string[];
  releaseDir: string;
  removedWriteIds: string[];
  retainedWriteIds: string[];
}

export interface EnterpriseStateStorageInspection {
  backupExists: boolean;
  backupWriteId?: string;
  current: boolean;
  format: EnterpriseStateStorageFormat;
  releaseCount: number;
  releaseDir: string;
  stateFilePath: string;
  writeId?: string;
}

export function enterpriseStatePartitionPaths(stateFilePath: string, writeId?: string) {
  const partsDir = `${stateFilePath}.parts`;
  const releaseDir = writeId ? path.join(partsDir, "releases", writeId) : partsDir;
  const snapshotDir = path.join(releaseDir, "snapshot");

  return {
    partsDir,
    releaseDir,
    snapshotDir,
    snapshotPath: path.join(releaseDir, "snapshot.json"),
    snapshotPartitionPaths: Object.fromEntries(
      Object.keys(SNAPSHOT_PARTITION_FIELDS).map((name) => [
        name,
        path.join(snapshotDir, `${name}.json`)
      ])
    ) as SnapshotPartitionPaths,
    auditLogPath: path.join(releaseDir, "audit-log.json")
  };
}

export function enterpriseSnapshotPartitionCoverage(
  snapshot?: Partial<EnterpriseSnapshot>
): EnterpriseSnapshotPartitionCoverage {
  const coveredFields = Array.from(SNAPSHOT_PARTITION_FIELD_COUNTS.keys()).sort();
  const duplicateFields = Array.from(SNAPSHOT_PARTITION_FIELD_COUNTS.entries())
    .filter(([, count]) => count > 1)
    .map(([field]) => field)
    .sort();
  const snapshotFields = snapshot ? Object.keys(snapshot) : [];
  const missingFields = snapshot
    ? coveredFields.filter((field) => !(field in snapshot))
    : [];
  const unexpectedFields = snapshot
    ? snapshotFields
        .filter((field) => !SNAPSHOT_PARTITION_FIELD_COUNTS.has(field as keyof EnterpriseSnapshot))
        .sort()
    : [];

  return {
    coveredFields,
    duplicateFields,
    missingFields,
    unexpectedFields
  };
}

function assertSnapshotPartitionCoverage(snapshot: Partial<EnterpriseSnapshot>): void {
  const coverage = enterpriseSnapshotPartitionCoverage(snapshot);
  const issues = [
    coverage.missingFields.length ? `missing fields: ${coverage.missingFields.join(", ")}` : "",
    coverage.duplicateFields.length ? `duplicate fields: ${coverage.duplicateFields.join(", ")}` : "",
    coverage.unexpectedFields.length
      ? `unexpected fields: ${coverage.unexpectedFields.join(", ")}`
      : ""
  ].filter(Boolean);

  if (issues.length) {
    throw new Error(`Enterprise snapshot partition coverage is invalid (${issues.join("; ")}).`);
  }
}

function isFullEnterpriseState(value: unknown): value is EnterpriseStateFile {
  const state = value as Partial<EnterpriseStateFile>;

  return state?.schemaVersion === 1 && Boolean(state.snapshot) && Array.isArray(state.auditLog);
}

function isPartitionedEnterpriseStateManifest(
  value: unknown
): value is PartitionedEnterpriseStateManifest {
  const manifest = value as Partial<PartitionedEnterpriseStateManifest>;

  return (
    manifest?.schemaVersion === 1 &&
    manifest.storage === "partitioned" &&
    Boolean(manifest.parts?.snapshot) &&
    Boolean(manifest.parts?.auditLog)
  );
}

function enterpriseStateStorageMetadata(
  value: EnterpriseStateFile | PartitionedEnterpriseStateManifest
): EnterpriseStateStorageMetadata {
  if (isFullEnterpriseState(value)) {
    return {
      current: false,
      format: "full"
    };
  }

  const writeId = writeIdFromManifest(value);
  const isV2 = value.storageVersion === 2 && Boolean(writeId);

  return {
    current: isV2,
    format: isV2 ? "partitioned_v2" : "partitioned_legacy",
    writeId
  };
}

function resolveStatePartPath(stateFilePath: string, partPath: string): string {
  return path.isAbsolute(partPath)
    ? partPath
    : path.resolve(path.dirname(stateFilePath), partPath);
}

function partitionEnterpriseSnapshot(snapshot: EnterpriseSnapshot): SnapshotPartitionValues {
  return Object.fromEntries(
    Object.entries(SNAPSHOT_PARTITION_FIELDS).map(([partitionName, fields]) => [
      partitionName,
      Object.fromEntries(fields.map((field) => [field, snapshot[field]]))
    ])
  ) as SnapshotPartitionValues;
}

function createStateWriteId(): string {
  return `write_${Date.now()}_${randomUUID().slice(0, 8)}`;
}

function releaseTimestamp(writeId: string): number {
  const match = /^write_(\d+)_/.exec(writeId);
  return match ? Number(match[1]) : 0;
}

function writeIdFromManifest(manifest: PartitionedEnterpriseStateManifest): string | undefined {
  if (manifest.writeId) {
    return manifest.writeId;
  }

  const snapshotParts =
    typeof manifest.parts.snapshot === "string"
      ? [manifest.parts.snapshot]
      : Object.values(manifest.parts.snapshot);
  const releasePath = [...snapshotParts, manifest.parts.auditLog].find((partPath) =>
    STATE_RELEASE_WRITE_ID_PATTERN.test(partPath)
  );

  return releasePath?.match(STATE_RELEASE_WRITE_ID_PATTERN)?.[1];
}

async function readManifestWriteId(filePath: string): Promise<string | undefined> {
  try {
    const parsed = JSON.parse(await fs.readFile(filePath, "utf8")) as unknown;
    return isPartitionedEnterpriseStateManifest(parsed) ? writeIdFromManifest(parsed) : undefined;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      return undefined;
    }

    throw error;
  }
}

async function stateReleaseWriteIds(stateFilePath: string): Promise<string[]> {
  const { partsDir } = enterpriseStatePartitionPaths(stateFilePath);
  const releaseDir = path.join(partsDir, "releases");

  try {
    return (await fs.readdir(releaseDir, { withFileTypes: true }))
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name)
      .filter((name) => name.startsWith("write_"));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      return [];
    }

    throw error;
  }
}

async function fileExists(filePath: string): Promise<boolean> {
  return fs.access(filePath).then(
    () => true,
    (error) => {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") {
        return false;
      }

      throw error;
    }
  );
}

export async function inspectEnterpriseStateStorage(
  stateFilePath: string,
  options: { backupFilePath?: string } = {}
): Promise<EnterpriseStateStorageInspection> {
  const { storage } = await readEnterpriseStateFromDisk(stateFilePath);
  const { partsDir } = enterpriseStatePartitionPaths(stateFilePath);
  const releaseDir = path.join(partsDir, "releases");
  const backupFilePath = options.backupFilePath ?? `${stateFilePath}.bak`;
  const backupExists = await fileExists(backupFilePath);
  const backupWriteId = backupExists ? await readManifestWriteId(backupFilePath) : undefined;

  return {
    backupExists,
    backupWriteId,
    current: storage.current,
    format: storage.format,
    releaseCount: (await stateReleaseWriteIds(stateFilePath)).length,
    releaseDir,
    stateFilePath,
    writeId: storage.writeId
  };
}

export async function cleanupEnterpriseStateReleases(
  stateFilePath: string,
  options: { retainLatest?: number; backupFilePath?: string } = {}
): Promise<EnterpriseStateReleaseCleanupResult> {
  const retainLatest = options.retainLatest ?? RETAIN_LATEST_STATE_RELEASES;
  const { partsDir } = enterpriseStatePartitionPaths(stateFilePath);
  const releaseDir = path.join(partsDir, "releases");
  const backupFilePath = options.backupFilePath ?? `${stateFilePath}.bak`;
  const protectedWriteIds = new Set(
    (
      await Promise.all([
        readManifestWriteId(stateFilePath),
        readManifestWriteId(backupFilePath)
      ])
    ).filter(Boolean) as string[]
  );

  const releaseEntries = await stateReleaseWriteIds(stateFilePath);

  if (!releaseEntries.length) {
    return {
      protectedWriteIds: Array.from(protectedWriteIds).sort(),
      releaseDir,
      removedWriteIds: [],
      retainedWriteIds: []
    };
  }

  const latestWriteIds = releaseEntries
    .toSorted((a, b) => releaseTimestamp(b) - releaseTimestamp(a) || b.localeCompare(a))
    .slice(0, retainLatest);
  const retainedWriteIds = new Set([...protectedWriteIds, ...latestWriteIds]);
  const removedWriteIds = releaseEntries.filter((writeId) => !retainedWriteIds.has(writeId));

  await Promise.all(
    removedWriteIds.map((writeId) =>
      fs.rm(path.join(releaseDir, writeId), { force: true, recursive: true })
    )
  );

  return {
    protectedWriteIds: Array.from(protectedWriteIds).sort(),
    releaseDir,
    removedWriteIds: removedWriteIds.sort(),
    retainedWriteIds: releaseEntries.filter((writeId) => !removedWriteIds.includes(writeId)).sort()
  };
}

async function writePartitionedSnapshot(
  stateFilePath: string,
  snapshot: EnterpriseSnapshot,
  writeId: string
): Promise<SnapshotPartitionPaths> {
  assertSnapshotPartitionCoverage(snapshot);
  const { snapshotPartitionPaths } = enterpriseStatePartitionPaths(stateFilePath, writeId);
  const partitions = partitionEnterpriseSnapshot(snapshot);

  for (const partitionName of Object.keys(SNAPSHOT_PARTITION_FIELDS) as SnapshotPartitionName[]) {
    await writeJsonFileAtomic(snapshotPartitionPaths[partitionName], partitions[partitionName]);
  }

  return Object.fromEntries(
    Object.entries(snapshotPartitionPaths).map(([partitionName, partitionPath]) => [
      partitionName,
      path.relative(path.dirname(stateFilePath), partitionPath)
    ])
  ) as SnapshotPartitionPaths;
}

async function readSnapshotFromManifest(
  stateFilePath: string,
  snapshotPart: PartitionedEnterpriseStateManifest["parts"]["snapshot"]
): Promise<EnterpriseSnapshot> {
  if (typeof snapshotPart === "string") {
    return readJsonFile(resolveStatePartPath(stateFilePath, snapshotPart));
  }

  const partitions = await Promise.all(
    Object.keys(SNAPSHOT_PARTITION_FIELDS).map(async (partitionName) =>
      readJsonFile<Record<string, unknown>>(
        resolveStatePartPath(stateFilePath, snapshotPart[partitionName as SnapshotPartitionName])
      )
    )
  );

  const snapshot = {
    ...BACKWARD_COMPATIBLE_SNAPSHOT_FIELD_DEFAULTS,
    ...Object.assign({}, ...partitions)
  } as EnterpriseSnapshot;
  assertSnapshotPartitionCoverage(snapshot);
  return snapshot;
}

async function readJsonFile<T>(filePath: string): Promise<T> {
  return JSON.parse(await fs.readFile(filePath, "utf8")) as T;
}

async function writeJsonFileAtomic(filePath: string, value: unknown): Promise<void> {
  await fs.mkdir(path.dirname(filePath), { recursive: true });

  const tmpPath = `${filePath}.${process.pid}.${randomUUID()}.tmp`;
  await fs.writeFile(tmpPath, JSON.stringify(value, null, 2));
  await fs.rename(tmpPath, filePath);
}

async function readPartitionedEnterpriseState(
  stateFilePath: string,
  manifest: PartitionedEnterpriseStateManifest
): Promise<EnterpriseStateFile> {
  return {
    schemaVersion: 1,
    updatedAt: manifest.updatedAt,
    snapshot: await readSnapshotFromManifest(stateFilePath, manifest.parts.snapshot),
    auditLog: await readJsonFile(resolveStatePartPath(stateFilePath, manifest.parts.auditLog))
  };
}

export async function readEnterpriseStateFromRaw(
  raw: string,
  stateFilePath: string
): Promise<EnterpriseStateFile> {
  const parsed = JSON.parse(raw) as unknown;

  return readEnterpriseStateFromParsed(parsed, stateFilePath);
}

async function readEnterpriseStateFromParsed(
  parsed: unknown,
  stateFilePath: string
): Promise<EnterpriseStateFile> {
  if (isFullEnterpriseState(parsed)) {
    return parsed;
  }

  if (isPartitionedEnterpriseStateManifest(parsed)) {
    return readPartitionedEnterpriseState(stateFilePath, parsed);
  }

  throw new Error("Enterprise state file has an unsupported shape.");
}

export async function readEnterpriseStateFromDisk(
  stateFilePath: string
): Promise<EnterpriseStateDiskRead> {
  const stat = await fs.stat(stateFilePath);
  const raw = await fs.readFile(stateFilePath, "utf8");
  const parsed = JSON.parse(raw) as unknown;
  const state = await readEnterpriseStateFromParsed(parsed, stateFilePath);

  if (!isFullEnterpriseState(parsed) && !isPartitionedEnterpriseStateManifest(parsed)) {
    throw new Error("Enterprise state file has an unsupported shape.");
  }

  return {
    state,
    storage: enterpriseStateStorageMetadata(parsed),
    mtimeMs: stat.mtimeMs
  };
}

export async function writeEnterpriseStateToDisk(
  stateFilePath: string,
  state: EnterpriseStateFile
): Promise<number> {
  const writeId = createStateWriteId();
  const { auditLogPath } = enterpriseStatePartitionPaths(stateFilePath, writeId);
  const snapshotParts = await writePartitionedSnapshot(stateFilePath, state.snapshot, writeId);
  await writeJsonFileAtomic(auditLogPath, state.auditLog);

  const manifest: PartitionedEnterpriseStateManifest = {
    schemaVersion: 1,
    storage: "partitioned",
    storageVersion: 2,
    updatedAt: state.updatedAt,
    writeId,
    parts: {
      snapshot: snapshotParts,
      auditLog: path.relative(path.dirname(stateFilePath), auditLogPath)
    }
  };

  await writeJsonFileAtomic(stateFilePath, manifest);
  return (await fs.stat(stateFilePath)).mtimeMs;
}
