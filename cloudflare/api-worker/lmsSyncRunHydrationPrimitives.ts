import type { QueryResultRow } from "pg";
import type {
  LmsSyncRun,
  LmsSyncRunRow,
  LmsSyncRunStatus,
  OperationalRecordDigestRow
} from "./lmsSyncWriteModel";
import {
  isRecord,
  isoTimestamp,
  nonEmptyString,
  nonNegativeInteger,
  timestampMs
} from "./requestPrimitives";

export const lmsSyncRunStatuses = new Set<LmsSyncRunStatus>([
  "queued",
  "synced",
  "failed",
  "retrying"
]);

function lmsSyncRunStatus(value: unknown, fallback: unknown): LmsSyncRunStatus {
  const candidate = nonEmptyString(value) ?? nonEmptyString(fallback);

  return candidate && lmsSyncRunStatuses.has(candidate as LmsSyncRunStatus)
    ? (candidate as LmsSyncRunStatus)
    : "queued";
}

function positiveInteger(value: unknown, fallback: number): number {
  return Math.max(1, nonNegativeInteger(value, fallback));
}

export function lmsSyncRunRowFromQueryRow(row: QueryResultRow): LmsSyncRunRow {
  return {
    external_key: nonEmptyString(row.external_key) ?? "unknown_lms_sync_run",
    payload: row.payload,
    status: nonEmptyString(row.status) ?? null,
    title: nonEmptyString(row.title) ?? null,
    updated_at: row.updated_at instanceof Date || typeof row.updated_at === "string"
      ? row.updated_at
      : null
  };
}

export function lmsSyncRunOperationalRowFromQueryRow(
  row: QueryResultRow
): LmsSyncRunRow & OperationalRecordDigestRow {
  return {
    ...lmsSyncRunRowFromQueryRow(row),
    payload_integrity_version: nonEmptyString(row.payload_integrity_version) ?? null,
    payload_sha256: nonEmptyString(row.payload_sha256) ?? null,
    record_type: nonEmptyString(row.record_type) ?? null
  };
}

export function lmsSyncRunFromRow(
  row: LmsSyncRunRow,
  tenantExternalKey: string
): LmsSyncRun {
  const payload = isRecord(row.payload) ? row.payload : {};

  return {
    assignmentId: nonEmptyString(payload.assignmentId) ?? "unknown_assignment",
    assignmentTitle: nonEmptyString(payload.assignmentTitle) ?? row.title ?? "Assignment",
    attempt: positiveInteger(payload.attempt, 1),
    classroomId: nonEmptyString(payload.classroomId),
    classroomName: nonEmptyString(payload.classroomName),
    completedAt: isoTimestamp(payload.completedAt),
    errorMessage: nonEmptyString(payload.errorMessage),
    externalUrl: nonEmptyString(payload.externalUrl),
    id: nonEmptyString(payload.id) ?? row.external_key,
    integrationId: nonEmptyString(payload.integrationId) ?? "unknown_integration",
    integrationName: nonEmptyString(payload.integrationName) ?? "Google Classroom",
    maxAttempts: positiveInteger(payload.maxAttempts, 3),
    nextRetryAt: isoTimestamp(payload.nextRetryAt),
    queuedAt:
      isoTimestamp(payload.queuedAt) ??
      isoTimestamp(row.updated_at) ??
      new Date().toISOString(),
    startedAt: isoTimestamp(payload.startedAt),
    status: lmsSyncRunStatus(payload.status, row.status),
    tenantId: tenantExternalKey,
    triggeredById: nonEmptyString(payload.triggeredById),
    triggeredByName: nonEmptyString(payload.triggeredByName)
  };
}

export function buildLmsSyncQueueSummary(
  runs: LmsSyncRun[],
  tenantExternalKey: string
) {
  const sortedRuns = [...runs].sort((first, second) => {
    const secondTime = timestampMs(second.completedAt ?? second.startedAt ?? second.queuedAt) ?? 0;
    const firstTime = timestampMs(first.completedAt ?? first.startedAt ?? first.queuedAt) ?? 0;

    return secondTime - firstTime || first.id.localeCompare(second.id);
  });

  return {
    failed: sortedRuns.filter((run) => run.status === "failed").length,
    generatedAt: new Date().toISOString(),
    queued: sortedRuns.filter((run) => run.status === "queued").length,
    retryable: sortedRuns.filter((run) => run.status === "failed" && run.attempt < run.maxAttempts).length,
    retrying: sortedRuns.filter((run) => run.status === "retrying").length,
    runs: sortedRuns,
    synced: sortedRuns.filter((run) => run.status === "synced").length,
    tenantId: tenantExternalKey
  };
}
