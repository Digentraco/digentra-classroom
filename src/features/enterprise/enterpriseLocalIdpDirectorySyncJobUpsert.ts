import { EnterpriseApiError } from "./enterpriseApiErrors";
import { nextLocalRosterSyncRunAt } from "./enterpriseLocalRosterSchedules";
import { withEnterpriseSnapshotDefaults } from "./enterpriseLocalSnapshotDefaults";
import {
  AuditLogEntry,
  EnterpriseSnapshot,
  IdentityProviderDirectorySyncJob,
  RosterSyncFrequency,
  UpsertIdentityProviderDirectorySyncJobInput
} from "./types";

export interface RunLocalIdentityProviderDirectorySyncJobUpsertInput {
  input: UpsertIdentityProviderDirectorySyncJobInput;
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

export interface RunLocalIdentityProviderDirectorySyncJobUpsertResult {
  snapshot: EnterpriseSnapshot;
  auditLog: AuditLogEntry[];
  job: IdentityProviderDirectorySyncJob;
}

export function localWebhookSecretPreview(secret: string): string {
  const trimmed = secret.trim();
  return trimmed.length <= 8 ? "*".repeat(Math.max(trimmed.length, 4)) : `${trimmed.slice(0, 4)}...${trimmed.slice(-4)}`;
}

export function localWebhookSecretHash(secret: string): string {
  let hash = 0;

  for (let index = 0; index < secret.length; index += 1) {
    hash = (hash * 31 + secret.charCodeAt(index)) >>> 0;
  }

  return hash.toString(16).padStart(8, "0");
}

export function runLocalIdentityProviderDirectorySyncJobUpsert({
  input,
  snapshot,
  auditLog,
  now = new Date().toISOString(),
  jobId = `local_idp_sync_job_${Date.now()}`,
  nextRunAtForFrequency = nextLocalRosterSyncRunAt,
  createAuditLogEntry
}: RunLocalIdentityProviderDirectorySyncJobUpsertInput): RunLocalIdentityProviderDirectorySyncJobUpsertResult {
  const existingJob = input.id
    ? snapshot.idpDirectorySyncJobs.find((job) => job.id === input.id)
    : undefined;
  const webhookSecret = input.webhookSecret?.trim();

  if (input.id && !existingJob) {
    throw new EnterpriseApiError("IdP directory sync job was not found.");
  }

  if (input.webhookEnabled && !(webhookSecret || existingJob?.webhookSecretConfigured)) {
    throw new EnterpriseApiError("Webhook-enabled IdP sync jobs need a signing secret.");
  }

  const job: IdentityProviderDirectorySyncJob = {
    id: existingJob?.id ?? jobId,
    tenantId: snapshot.tenant.id,
    providerName: input.providerName.trim(),
    adapter: input.adapter ?? existingJob?.adapter ?? "generic_scim",
    enabled: input.enabled,
    frequency: input.frequency,
    mode: input.mode,
    status: input.enabled ? "scheduled" : "paused",
    nextRunAt:
      input.enabled && input.frequency !== "manual"
        ? input.nextRunAt ?? existingJob?.nextRunAt ?? nextRunAtForFrequency(input.frequency)
        : undefined,
    lastRunAt: existingJob?.lastRunAt,
    lastRunStatus: existingJob?.lastRunStatus,
    deprovisionMissingUsers: Boolean(input.deprovisionMissingUsers),
    webhookEnabled: Boolean(input.webhookEnabled),
    webhookSecretConfigured: Boolean(input.webhookEnabled && (webhookSecret || existingJob?.webhookSecretConfigured)),
    webhookSecretHash: webhookSecret ? localWebhookSecretHash(webhookSecret) : existingJob?.webhookSecretHash,
    webhookSecretPreview: webhookSecret ? localWebhookSecretPreview(webhookSecret) : existingJob?.webhookSecretPreview,
    sampleUsers: input.sampleUsers,
    updatedAt: now
  };
  const nextSnapshot = withEnterpriseSnapshotDefaults({
    ...snapshot,
    idpDirectorySyncJobs: existingJob
      ? snapshot.idpDirectorySyncJobs.map((item) => (item.id === job.id ? job : item))
      : [job, ...snapshot.idpDirectorySyncJobs]
  });

  return {
    snapshot: nextSnapshot,
    auditLog: [
      createAuditLogEntry("idp.directory_sync.scheduled", "idp_directory_sync_job", job.id, {
        providerName: job.providerName,
        enabled: job.enabled,
        frequency: job.frequency,
        mode: job.mode,
        webhookEnabled: job.webhookEnabled,
        webhookSecretConfigured: job.webhookSecretConfigured,
        deprovisionMissingUsers: job.deprovisionMissingUsers
      }),
      ...auditLog
    ],
    job
  };
}
