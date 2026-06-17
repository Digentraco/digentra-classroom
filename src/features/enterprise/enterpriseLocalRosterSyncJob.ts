import { EnterpriseApiError } from "./enterpriseApiErrors";
import { recomputeApprovalQueue } from "./enterpriseLocalLaunchReadiness";
import { runLocalRosterImport } from "./enterpriseLocalRosterImport";
import { nextLocalRosterSyncRunAt } from "./enterpriseLocalRosterSchedules";
import {
  AuditLogEntry,
  EnterpriseSnapshot,
  RosterSyncFrequency,
  RosterSyncJobRunResult,
  RunRosterSyncJobInput
} from "./types";

export interface RunLocalRosterSyncJobInput {
  input: RunRosterSyncJobInput;
  snapshot: EnterpriseSnapshot;
  auditLog: AuditLogEntry[];
  now?: string;
  syncRunId?: string;
  nextRunAtForFrequency?: (frequency: RosterSyncFrequency) => string | undefined;
  createAuditLogEntry: (
    action: AuditLogEntry["action"],
    entityType: AuditLogEntry["entityType"],
    entityId?: string,
    metadata?: AuditLogEntry["metadata"]
  ) => AuditLogEntry;
}

export interface RunLocalRosterSyncJobResult extends RosterSyncJobRunResult {
  auditLog: AuditLogEntry[];
}

export function runLocalRosterSyncJob({
  input,
  snapshot,
  auditLog,
  now = new Date().toISOString(),
  syncRunId = `local_roster_sync_run_${Date.now()}`,
  nextRunAtForFrequency = nextLocalRosterSyncRunAt,
  createAuditLogEntry
}: RunLocalRosterSyncJobInput): RunLocalRosterSyncJobResult {
  const job = snapshot.rosterSyncJobs.find((item) => item.id === input.jobId);

  if (!job) {
    throw new EnterpriseApiError("Roster sync job was not found.");
  }

  if (!job.enabled) {
    throw new EnterpriseApiError("Roster sync job is paused.");
  }

  const importResult = runLocalRosterImport({
    input: {
      source: job.source,
      mode: job.mode,
      teachers: job.samplePayload.teachers ?? [],
      classrooms: job.samplePayload.classrooms ?? [],
      students: job.samplePayload.students ?? []
    },
    snapshot,
    auditLog,
    now,
    createAuditLogEntry
  });
  const syncRun = {
    id: syncRunId,
    tenantId: snapshot.tenant.id,
    jobId: job.id,
    providerName: job.providerName,
    source: job.source,
    mode: job.mode,
    status: importResult.importRun.status === "blocked" ? "blocked" as const : "completed" as const,
    importRunId: importResult.importRun.id,
    summary: importResult.importRun.summary,
    issueCount: importResult.importRun.issues.length,
    startedAt: now,
    completedAt: now,
    errorMessage:
      importResult.importRun.status === "blocked"
        ? "Roster import validation blocked sync apply."
        : undefined
  };
  const nextSnapshot = recomputeApprovalQueue({
    ...importResult.snapshot,
    rosterSyncRuns: [syncRun, ...importResult.snapshot.rosterSyncRuns],
    rosterSyncJobs: importResult.snapshot.rosterSyncJobs.map((item) =>
      item.id === job.id
        ? {
            ...item,
            status: syncRun.status === "blocked" ? "needs_attention" as const : "scheduled" as const,
            lastRunAt: now,
            lastRunStatus: syncRun.status,
            nextRunAt: nextRunAtForFrequency(item.frequency),
            updatedAt: now
          }
        : item
    )
  });

  return {
    snapshot: nextSnapshot,
    auditLog: [
      createAuditLogEntry("roster.sync.run", "roster_sync", syncRun.id, {
        jobId: job.id,
        status: syncRun.status,
        importRunId: importResult.importRun.id,
        errors: importResult.importRun.summary.errors,
        warnings: importResult.importRun.summary.warnings
      }),
      ...importResult.auditLog
    ],
    syncRun,
    importRun: importResult.importRun
  };
}
