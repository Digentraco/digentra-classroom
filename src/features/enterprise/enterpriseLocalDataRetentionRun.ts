import {
  AuditLogEntry,
  DataRetentionRun,
  DataRetentionSummary,
  EnterpriseSnapshot,
  RunDataRetentionInput
} from "./types";

const emptyDataRetentionSummary: DataRetentionSummary = {
  auditLog: 0,
  policyDecisions: 0,
  policyViolations: 0,
  expiredSessions: 0,
  expiredInvitations: 0
};

export interface RunLocalDataRetentionInput {
  input: RunDataRetentionInput;
  snapshot: EnterpriseSnapshot;
  auditLog: AuditLogEntry[];
  now?: string;
  currentTimeMs?: number;
  retentionRunId?: string;
  createAuditLogEntry: (
    action: AuditLogEntry["action"],
    entityType: AuditLogEntry["entityType"],
    entityId?: string,
    metadata?: AuditLogEntry["metadata"]
  ) => AuditLogEntry;
}

export interface RunLocalDataRetentionResult {
  snapshot: EnterpriseSnapshot;
  auditLog: AuditLogEntry[];
  run: DataRetentionRun;
}

export function runLocalDataRetention({
  input,
  snapshot,
  auditLog,
  now = new Date().toISOString(),
  currentTimeMs = new Date(now).getTime(),
  retentionRunId = `local_retention_${Date.now()}`,
  createAuditLogEntry
}: RunLocalDataRetentionInput): RunLocalDataRetentionResult {
  const run: DataRetentionRun = {
    id: retentionRunId,
    tenantId: snapshot.tenant.id,
    mode: input.mode,
    status: "completed",
    retentionDays: snapshot.securityPolicy.dataRetentionDays,
    cutoffDate: new Date(
      currentTimeMs - snapshot.securityPolicy.dataRetentionDays * 24 * 60 * 60 * 1000
    ).toISOString(),
    summary: emptyDataRetentionSummary,
    removed: emptyDataRetentionSummary,
    legalHoldEnabled: snapshot.securityPolicy.legalHoldEnabled,
    legalHoldReason: snapshot.securityPolicy.legalHoldReason,
    startedById: snapshot.user.id,
    startedByName: snapshot.user.name,
    createdAt: now,
    completedAt: now
  };
  const nextSnapshot = {
    ...snapshot,
    retentionRuns: [run, ...snapshot.retentionRuns]
  };

  return {
    snapshot: nextSnapshot,
    auditLog: [
      createAuditLogEntry("data.retention.run", "retention_run", run.id, {
        mode: input.mode,
        legalHoldEnabled: snapshot.securityPolicy.legalHoldEnabled,
        legalHoldReason: snapshot.securityPolicy.legalHoldReason ?? null
      }),
      ...auditLog
    ],
    run
  };
}
