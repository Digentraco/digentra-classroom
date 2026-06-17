import { EnterpriseApiError } from "./enterpriseApiErrors";
import { runLocalIdentityProviderDirectorySync } from "./enterpriseLocalIdpDirectorySync";
import { withEnterpriseSnapshotDefaults } from "./enterpriseLocalSnapshotDefaults";
import {
  AuditLogEntry,
  EnterpriseSnapshot,
  IdentityProviderDirectoryEventRetryResult,
  RetryIdentityProviderDirectoryEventInput
} from "./types";

export interface RunLocalIdentityProviderDirectoryEventRetryInput {
  input: RetryIdentityProviderDirectoryEventInput;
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

export interface RunLocalIdentityProviderDirectoryEventRetryResult
  extends IdentityProviderDirectoryEventRetryResult {
  auditLog: AuditLogEntry[];
}

export function runLocalIdentityProviderDirectoryEventRetry({
  input,
  snapshot,
  auditLog,
  now = new Date().toISOString(),
  createAuditLogEntry
}: RunLocalIdentityProviderDirectoryEventRetryInput): RunLocalIdentityProviderDirectoryEventRetryResult {
  const event = snapshot.idpDirectoryEventQueue.find((item) => item.id === input.eventId);

  if (!event) {
    throw new EnterpriseApiError("IdP directory event was not found.");
  }

  if (event.status === "completed") {
    throw new EnterpriseApiError("Completed IdP directory events cannot be retried.");
  }

  const result = runLocalIdentityProviderDirectorySync({
    input: {
      providerName: event.providerName,
      adapter: event.adapter,
      mode: event.mode,
      users: event.users,
      deprovisionMissingUsers: event.deprovisionMissingUsers,
      jobId: event.jobId,
      trigger: event.trigger
    },
    snapshot,
    auditLog,
    now,
    createAuditLogEntry
  });
  const attempts = event.attempts + 1;
  const status =
    result.syncRun.status === "completed"
      ? "completed" as const
      : attempts >= event.maxAttempts
        ? "dead_letter" as const
        : "retrying" as const;
  const updatedEvent = {
    ...event,
    attempts,
    status,
    syncRunId: result.syncRun.id,
    lastError:
      result.syncRun.status === "blocked"
        ? `${result.syncRun.summary.errors} validation error(s) blocked directory sync.`
        : undefined,
    nextAttemptAt:
      status === "retrying"
        ? new Date(new Date(now).getTime() + 5 * 60 * 1000).toISOString()
        : undefined,
    completedAt: status === "completed" ? now : event.completedAt,
    deadLetteredAt: status === "dead_letter" ? now : event.deadLetteredAt,
    updatedAt: now
  };
  const nextSnapshot = withEnterpriseSnapshotDefaults({
    ...result.snapshot,
    idpDirectoryEventQueue: result.snapshot.idpDirectoryEventQueue.map((item) =>
      item.id === event.id ? updatedEvent : item
    )
  });

  return {
    snapshot: nextSnapshot,
    auditLog: result.auditLog,
    event: updatedEvent,
    syncRun: result.syncRun,
    job: nextSnapshot.idpDirectorySyncJobs.find((job) => job.id === event.jobId)
  };
}
