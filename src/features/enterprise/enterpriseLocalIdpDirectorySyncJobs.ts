import { EnterpriseApiError } from "./enterpriseApiErrors";
import { runLocalIdentityProviderDirectorySync } from "./enterpriseLocalIdpDirectorySync";
import { nextLocalRosterSyncRunAt } from "./enterpriseLocalRosterSchedules";
import { withEnterpriseSnapshotDefaults } from "./enterpriseLocalSnapshotDefaults";
import {
  AuditLogEntry,
  EnterpriseSnapshot,
  IdentityProviderDirectorySyncJobRunResult,
  RunIdentityProviderDirectorySyncJobInput
} from "./types";

export interface RunLocalIdentityProviderDirectorySyncJobInput {
  input: RunIdentityProviderDirectorySyncJobInput;
  snapshot: EnterpriseSnapshot;
  auditLog: AuditLogEntry[];
  now?: string;
  createAuditLogEntry: (
    action: AuditLogEntry["action"],
    entityType: AuditLogEntry["entityType"],
    entityId?: string,
    metadata?: AuditLogEntry["metadata"]
  ) => AuditLogEntry;
}

export interface RunLocalIdentityProviderDirectorySyncJobResult
  extends IdentityProviderDirectorySyncJobRunResult {
  auditLog: AuditLogEntry[];
}

export function runLocalIdentityProviderDirectorySyncJob({
  input,
  snapshot,
  auditLog,
  now = new Date().toISOString(),
  createAuditLogEntry
}: RunLocalIdentityProviderDirectorySyncJobInput): RunLocalIdentityProviderDirectorySyncJobResult {
  const job = snapshot.idpDirectorySyncJobs.find((item) => item.id === input.jobId);

  if (!job) {
    throw new EnterpriseApiError("IdP directory sync job was not found.");
  }

  if (!job.enabled) {
    throw new EnterpriseApiError("IdP directory sync job is paused.");
  }

  const trigger = input.trigger ?? "manual";
  const event = {
    id: `local_idp_event_${Date.now()}`,
    tenantId: snapshot.tenant.id,
    jobId: job.id,
    providerName: job.providerName,
    adapter: job.adapter,
    trigger,
    mode: job.mode,
    status: "processing" as const,
    users: job.sampleUsers,
    deprovisionMissingUsers: job.deprovisionMissingUsers,
    payloadHash: `local_${Date.now()}`,
    userCount: job.sampleUsers.length,
    attempts: 1,
    maxAttempts: 3,
    createdAt: now,
    updatedAt: now
  };
  const result = runLocalIdentityProviderDirectorySync({
    input: {
      providerName: job.providerName,
      adapter: job.adapter,
      mode: job.mode,
      users: job.sampleUsers,
      deprovisionMissingUsers: job.deprovisionMissingUsers,
      jobId: job.id,
      trigger
    },
    snapshot,
    auditLog,
    now,
    createAuditLogEntry
  });
  const completedAt = result.syncRun.appliedAt ?? result.syncRun.createdAt;
  const updatedJob = {
    ...job,
    status: result.syncRun.status === "blocked" ? "needs_attention" as const : "scheduled" as const,
    lastRunAt: completedAt,
    lastRunStatus: result.syncRun.status,
    nextRunAt:
      job.enabled && job.frequency !== "manual"
        ? nextLocalRosterSyncRunAt(job.frequency)
        : undefined,
    updatedAt: completedAt
  };
  const nextSnapshot = withEnterpriseSnapshotDefaults({
    ...result.snapshot,
    idpDirectoryEventQueue: [
      {
        ...event,
        status: result.syncRun.status === "completed" ? "completed" as const : "retrying" as const,
        syncRunId: result.syncRun.id,
        lastError:
          result.syncRun.status === "blocked"
            ? `${result.syncRun.summary.errors} validation error(s) blocked directory sync.`
            : undefined,
        nextAttemptAt:
          result.syncRun.status === "blocked"
            ? new Date(Date.now() + 5 * 60 * 1000).toISOString()
            : undefined,
        completedAt: result.syncRun.status === "completed" ? completedAt : undefined,
        updatedAt: completedAt
      },
      ...result.snapshot.idpDirectoryEventQueue
    ],
    idpDirectorySyncJobs: result.snapshot.idpDirectorySyncJobs.map((item) =>
      item.id === job.id ? updatedJob : item
    )
  });

  return {
    snapshot: nextSnapshot,
    auditLog: result.auditLog,
    syncRun: result.syncRun,
    job: updatedJob,
    event: nextSnapshot.idpDirectoryEventQueue[0]
  };
}
