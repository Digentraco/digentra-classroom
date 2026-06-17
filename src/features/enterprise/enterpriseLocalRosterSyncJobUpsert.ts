import { EnterpriseApiError } from "./enterpriseApiErrors";
import { recomputeApprovalQueue } from "./enterpriseLocalLaunchReadiness";
import { nextLocalRosterSyncRunAt } from "./enterpriseLocalRosterSchedules";
import {
  AuditLogEntry,
  EnterpriseSnapshot,
  RosterSyncFrequency,
  RosterSyncJob,
  UpsertRosterSyncJobInput
} from "./types";

export interface RunLocalRosterSyncJobUpsertInput {
  input: UpsertRosterSyncJobInput;
  snapshot: EnterpriseSnapshot;
  auditLog: AuditLogEntry[];
  now?: string;
  jobId?: string;
  nextRunAtForFrequency?: (frequency: RosterSyncFrequency) => string | undefined;
  createAuditLogEntry: (
    action: AuditLogEntry["action"],
    entityType: AuditLogEntry["entityType"],
    entityId?: string,
    metadata?: AuditLogEntry["metadata"]
  ) => AuditLogEntry;
}

export interface RunLocalRosterSyncJobUpsertResult {
  snapshot: EnterpriseSnapshot;
  auditLog: AuditLogEntry[];
  job: RosterSyncJob;
}

export function runLocalRosterSyncJobUpsert({
  input,
  snapshot,
  auditLog,
  now = new Date().toISOString(),
  jobId = `local_sync_${Date.now()}`,
  nextRunAtForFrequency = nextLocalRosterSyncRunAt,
  createAuditLogEntry
}: RunLocalRosterSyncJobUpsertInput): RunLocalRosterSyncJobUpsertResult {
  const existingJob = input.id
    ? snapshot.rosterSyncJobs.find((job) => job.id === input.id)
    : undefined;

  if (input.id && !existingJob) {
    throw new EnterpriseApiError("Roster sync job was not found.");
  }

  const job: RosterSyncJob = {
    id: existingJob?.id ?? jobId,
    tenantId: snapshot.tenant.id,
    source: input.source,
    providerName: input.providerName.trim(),
    enabled: input.enabled,
    frequency: input.frequency,
    mode: input.mode,
    status: input.enabled ? "scheduled" : "paused",
    nextRunAt: input.enabled ? input.nextRunAt ?? nextRunAtForFrequency(input.frequency) : undefined,
    lastRunAt: existingJob?.lastRunAt,
    lastRunStatus: existingJob?.lastRunStatus,
    samplePayload: {
      teachers: input.samplePayload.teachers ?? [],
      classrooms: input.samplePayload.classrooms ?? [],
      students: input.samplePayload.students ?? []
    },
    updatedAt: now
  };
  const nextSnapshot = recomputeApprovalQueue({
    ...snapshot,
    rosterSyncJobs: existingJob
      ? snapshot.rosterSyncJobs.map((item) => (item.id === job.id ? job : item))
      : [job, ...snapshot.rosterSyncJobs]
  });

  return {
    snapshot: nextSnapshot,
    auditLog: [
      createAuditLogEntry("roster.sync.scheduled", "roster_sync", job.id, {
        source: job.source,
        providerName: job.providerName,
        enabled: job.enabled,
        frequency: job.frequency,
        mode: job.mode
      }),
      ...auditLog
    ],
    job
  };
}
