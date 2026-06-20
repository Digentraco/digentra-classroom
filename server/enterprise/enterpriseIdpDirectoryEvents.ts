import { createHash, createHmac, randomUUID, timingSafeEqual } from "crypto";
import type {
  AuditAction,
  AuditLogEntry,
  EnterpriseSnapshot,
  IdpDirectoryUserRow,
  IdentityProviderDirectoryAdapter,
  IdentityProviderDirectoryEventQueueItem,
  IdentityProviderDirectorySyncJob,
  IdentityProviderDirectorySyncRun,
  IdentityProviderDirectorySyncTrigger,
  RosterSyncFrequency,
  UpsertIdentityProviderDirectorySyncJobInput
} from "../../src/features/enterprise/types";
import { EnterpriseRepositoryError } from "./enterpriseErrors";
import { validateUpsertIdentityProviderDirectorySyncJobInput } from "./enterpriseIdentityAccessValidation";
import type { EnterpriseStateFile } from "./enterpriseStateTypes";

export interface IdentityProviderDirectoryEventActor {
  tenantId: string;
}

export interface IdentityProviderDirectorySyncJobWorkflowActor {
  id: string;
  name: string;
  tenantId: string;
}

export interface IdentityProviderDirectorySyncJobWorkflowDependencies<
  Actor extends IdentityProviderDirectorySyncJobWorkflowActor
> {
  assertTenantScoped: (actor: Actor, tenantId?: string) => void;
  createAuditLogEntry: (
    actor: Actor,
    action: AuditAction,
    entityType: AuditLogEntry["entityType"],
    entityId?: string,
    metadata?: AuditLogEntry["metadata"]
  ) => AuditLogEntry;
  hashWebhookSecret: (secret: string) => string;
  identityProviderDirectoryAdapterFromName: (
    providerName: string
  ) => IdentityProviderDirectoryAdapter;
  loadState: () => Promise<EnterpriseStateFile>;
  nextRosterSyncRunAt: (frequency: RosterSyncFrequency, from?: Date) => string | undefined;
  updateState: (
    mutator: (state: EnterpriseStateFile) => EnterpriseStateFile
  ) => Promise<EnterpriseStateFile>;
  webhookSecretPreview: (secret: string) => string;
}

export function normalizeIdentityProviderDirectoryUsers(
  adapter: IdentityProviderDirectoryAdapter,
  users: IdpDirectoryUserRow[]
): IdpDirectoryUserRow[] {
  return users.map((user) => {
    const groups = Array.from(
      new Set([
        ...(user.groups ?? []),
        ...(Array.isArray(user.claims?.groups) ? user.claims.groups.map(String) : []),
        ...(adapter === "microsoft_entra" && Array.isArray(user.claims?.roles)
          ? user.claims.roles.map(String)
          : [])
      ])
    );

    return {
      ...user,
      email: user.email.trim().toLowerCase(),
      name: user.name?.trim(),
      groups,
      claims: {
        ...(user.claims ?? {}),
        groups,
        adapter
      }
    };
  });
}

export function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) {
    return `[${value.map(canonicalJson).join(",")}]`;
  }

  if (value && typeof value === "object") {
    const record = value as Record<string, unknown>;

    return `{${Object.keys(record)
      .filter((key) => record[key] !== undefined)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${canonicalJson(record[key])}`)
      .join(",")}}`;
  }

  return JSON.stringify(value);
}

export function identityProviderDirectoryPayloadHash(input: {
  users: IdpDirectoryUserRow[];
  deprovisionMissingUsers?: boolean;
}): string {
  return createHash("sha256")
    .update(
      canonicalJson({
        deprovisionMissingUsers: Boolean(input.deprovisionMissingUsers),
        users: input.users
      })
    )
    .digest("hex");
}

export function buildIdentityProviderDirectoryEvent(input: {
  job: IdentityProviderDirectorySyncJob;
  trigger: IdentityProviderDirectorySyncTrigger;
  users: IdpDirectoryUserRow[];
  deprovisionMissingUsers: boolean;
  actor: IdentityProviderDirectoryEventActor;
  webhookReplayKey?: string;
  webhookTimestamp?: string;
}): IdentityProviderDirectoryEventQueueItem {
  const now = new Date().toISOString();
  const users = normalizeIdentityProviderDirectoryUsers(input.job.adapter, input.users);

  return {
    id: `idp_event_${Date.now()}_${randomUUID().slice(0, 8)}`,
    tenantId: input.actor.tenantId,
    jobId: input.job.id,
    providerName: input.job.providerName,
    adapter: input.job.adapter,
    trigger: input.trigger,
    mode: input.job.mode,
    status: "queued",
    users,
    deprovisionMissingUsers: input.deprovisionMissingUsers,
    payloadHash: identityProviderDirectoryPayloadHash({
      users,
      deprovisionMissingUsers: input.deprovisionMissingUsers
    }),
    webhookReplayKey: input.webhookReplayKey,
    webhookTimestamp: input.webhookTimestamp,
    userCount: users.length,
    attempts: 0,
    maxAttempts: 3,
    createdAt: now,
    updatedAt: now
  };
}

export function nextIdentityProviderDirectoryRetryAt(attempts: number): string {
  const minutes = Math.min(60, Math.max(5, 5 * 2 ** Math.max(attempts - 1, 0)));
  return new Date(Date.now() + minutes * 60 * 1000).toISOString();
}

export function markIdentityProviderDirectoryEventProcessingState(
  event: IdentityProviderDirectoryEventQueueItem,
  now: string
): IdentityProviderDirectoryEventQueueItem {
  if (event.status === "completed") {
    throw new EnterpriseRepositoryError(409, "Completed IdP directory events cannot be retried.");
  }

  return {
    ...event,
    status: "processing",
    attempts: event.attempts + 1,
    nextAttemptAt: undefined,
    updatedAt: now
  };
}

export function finalizeIdentityProviderDirectoryEventState(input: {
  event: IdentityProviderDirectoryEventQueueItem;
  now: string;
  syncRun?: IdentityProviderDirectorySyncRun;
  errorMessage?: string;
}): IdentityProviderDirectoryEventQueueItem {
  const completed = input.syncRun?.status === "completed" && !input.errorMessage;
  const exhausted = !completed && input.event.attempts >= input.event.maxAttempts;
  const status: IdentityProviderDirectoryEventQueueItem["status"] = completed
    ? "completed"
    : exhausted
      ? "dead_letter"
      : "retrying";

  return {
    ...input.event,
    status,
    syncRunId: input.syncRun?.id ?? input.event.syncRunId,
    lastError:
      input.errorMessage ??
      (input.syncRun?.status === "blocked"
        ? `${input.syncRun.summary.errors} validation error(s) blocked directory sync.`
        : undefined),
    nextAttemptAt:
      status === "retrying" ? nextIdentityProviderDirectoryRetryAt(input.event.attempts) : undefined,
    completedAt: status === "completed" ? input.now : input.event.completedAt,
    deadLetteredAt: status === "dead_letter" ? input.now : input.event.deadLetteredAt,
    updatedAt: input.now
  };
}

export function normalizeIdentityProviderDirectoryEventQueue(input: {
  events?: IdentityProviderDirectoryEventQueueItem[];
  fallbackEvents?: IdentityProviderDirectoryEventQueueItem[];
  tenantId: string;
  adapterFromProviderName: (providerName: string) => IdentityProviderDirectoryAdapter;
  now?: string;
}): IdentityProviderDirectoryEventQueueItem[] {
  const now = input.now ?? new Date().toISOString();

  return (input.events ?? input.fallbackEvents ?? []).map((event) => ({
    ...event,
    tenantId: event.tenantId ?? input.tenantId,
    adapter: event.adapter ?? input.adapterFromProviderName(event.providerName),
    trigger: event.trigger ?? "scheduled",
    mode: event.mode ?? "dry_run",
    status: event.status ?? "queued",
    users: event.users ?? [],
    deprovisionMissingUsers: Boolean(event.deprovisionMissingUsers),
    payloadHash:
      event.payloadHash ??
      identityProviderDirectoryPayloadHash({
        users: event.users ?? [],
        deprovisionMissingUsers: Boolean(event.deprovisionMissingUsers)
      }),
    userCount: event.userCount ?? event.users?.length ?? 0,
    attempts: event.attempts ?? 0,
    maxAttempts: event.maxAttempts ?? 3,
    createdAt: event.createdAt || now,
    updatedAt: event.updatedAt || event.createdAt || now
  }));
}

export function normalizeIdentityProviderDirectorySyncJobs(input: {
  jobs?: IdentityProviderDirectorySyncJob[];
  fallbackJobs?: IdentityProviderDirectorySyncJob[];
  tenantId: string;
  adapterFromProviderName: (providerName: string) => IdentityProviderDirectoryAdapter;
  hashWebhookSecret: (secret: string) => string;
  webhookSecretPreview: (secret: string) => string;
  now?: string;
}): IdentityProviderDirectorySyncJob[] {
  const now = input.now ?? new Date().toISOString();

  return (input.jobs ?? input.fallbackJobs ?? []).map((job) => ({
    ...job,
    tenantId: job.tenantId ?? input.tenantId,
    adapter: job.adapter ?? input.adapterFromProviderName(job.providerName),
    status: job.status ?? (job.enabled ? "scheduled" : "paused"),
    frequency: job.frequency ?? "daily",
    mode: job.mode ?? "dry_run",
    deprovisionMissingUsers: Boolean(job.deprovisionMissingUsers),
    webhookEnabled: Boolean(job.webhookEnabled),
    webhookSecretConfigured: Boolean(job.webhookSecretConfigured || job.webhookSecret),
    webhookSecretHash:
      job.webhookSecretHash ??
      (job.webhookSecret ? input.hashWebhookSecret(job.webhookSecret) : undefined),
    webhookSecretPreview:
      job.webhookSecretPreview ??
      (job.webhookSecret ? input.webhookSecretPreview(job.webhookSecret) : undefined),
    sampleUsers: job.sampleUsers ?? [],
    updatedAt: job.updatedAt || now
  }));
}

export function ensureIdentityProviderDirectorySyncJobInput(
  input: UpsertIdentityProviderDirectorySyncJobInput,
  existingJob?: IdentityProviderDirectorySyncJob
): void {
  if (input.enabled && input.frequency !== "manual" && !input.sampleUsers.length) {
    throw new EnterpriseRepositoryError(
      400,
      "Enabled scheduled IdP sync jobs need sample users for validation in this MVP."
    );
  }

  if (input.webhookEnabled && !(input.webhookSecret?.trim() || existingJob?.webhookSecret)) {
    throw new EnterpriseRepositoryError(
      400,
      "Webhook-enabled IdP sync jobs need a signing secret."
    );
  }
}

export function buildIdentityProviderDirectorySyncJob(input: {
  actor: IdentityProviderDirectorySyncJobWorkflowActor;
  adapterFromProviderName: (providerName: string) => IdentityProviderDirectoryAdapter;
  existingJob?: IdentityProviderDirectorySyncJob;
  hashWebhookSecret: (secret: string) => string;
  nextRosterSyncRunAt: (frequency: RosterSyncFrequency, from?: Date) => string | undefined;
  request: UpsertIdentityProviderDirectorySyncJobInput;
  webhookSecretPreview: (secret: string) => string;
}): IdentityProviderDirectorySyncJob {
  const now = new Date();
  const webhookSecret = input.request.webhookSecret?.trim() || input.existingJob?.webhookSecret;

  return {
    id: input.existingJob?.id ?? `idp_sync_job_${Date.now()}_${randomUUID().slice(0, 8)}`,
    tenantId: input.actor.tenantId,
    providerName: input.request.providerName.trim(),
    adapter:
      input.request.adapter ??
      input.existingJob?.adapter ??
      input.adapterFromProviderName(input.request.providerName),
    enabled: input.request.enabled,
    frequency: input.request.frequency,
    mode: input.request.mode,
    status: input.request.enabled ? "scheduled" : "paused",
    nextRunAt:
      input.request.enabled && input.request.frequency !== "manual"
        ? input.request.nextRunAt ||
          input.existingJob?.nextRunAt ||
          input.nextRosterSyncRunAt(input.request.frequency, now)
        : undefined,
    lastRunAt: input.existingJob?.lastRunAt,
    lastRunStatus: input.existingJob?.lastRunStatus,
    deprovisionMissingUsers: Boolean(input.request.deprovisionMissingUsers),
    webhookEnabled: Boolean(input.request.webhookEnabled),
    webhookSecretConfigured: Boolean(input.request.webhookEnabled && webhookSecret),
    webhookSecretHash: webhookSecret ? input.hashWebhookSecret(webhookSecret) : input.existingJob?.webhookSecretHash,
    webhookSecretPreview: webhookSecret ? input.webhookSecretPreview(webhookSecret) : input.existingJob?.webhookSecretPreview,
    webhookSecret,
    sampleUsers: input.request.sampleUsers,
    updatedAt: now.toISOString()
  };
}

export function identityProviderDirectorySyncJobScheduledAuditMetadata(
  job: IdentityProviderDirectorySyncJob
): Record<string, boolean | string> {
  return {
    providerName: job.providerName,
    adapter: job.adapter,
    enabled: job.enabled,
    frequency: job.frequency,
    mode: job.mode,
    webhookEnabled: job.webhookEnabled,
    webhookSecretConfigured: job.webhookSecretConfigured,
    deprovisionMissingUsers: job.deprovisionMissingUsers
  };
}

export function applyIdentityProviderDirectorySyncJobStatePatch(input: {
  auditEntry: AuditLogEntry;
  existingJob?: IdentityProviderDirectorySyncJob;
  job: IdentityProviderDirectorySyncJob;
  state: EnterpriseStateFile;
}): EnterpriseStateFile {
  return {
    ...input.state,
    snapshot: {
      ...input.state.snapshot,
      idpDirectorySyncJobs: input.existingJob
        ? input.state.snapshot.idpDirectorySyncJobs.map((item) =>
            item.id === input.job.id ? input.job : item
          )
        : [input.job, ...input.state.snapshot.idpDirectorySyncJobs]
    },
    auditLog: [input.auditEntry, ...input.state.auditLog]
  };
}

export async function runIdentityProviderDirectorySyncJobUpsertWorkflow<
  Actor extends IdentityProviderDirectorySyncJobWorkflowActor
>(input: {
  actor: Actor;
  baseSnapshot?: EnterpriseSnapshot;
  dependencies: IdentityProviderDirectorySyncJobWorkflowDependencies<Actor>;
  request: UpsertIdentityProviderDirectorySyncJobInput;
}): Promise<EnterpriseSnapshot> {
  const request = validateUpsertIdentityProviderDirectorySyncJobInput(input.request);
  const currentState = await input.dependencies.loadState();
  const baselineSnapshot = input.baseSnapshot ?? currentState.snapshot;
  input.dependencies.assertTenantScoped(input.actor, baselineSnapshot.tenant.id);

  const existingJob = request.id
    ? baselineSnapshot.idpDirectorySyncJobs.find((job) => job.id === request.id)
    : undefined;

  if (request.id && !existingJob) {
    throw new EnterpriseRepositoryError(404, "IdP directory sync job was not found.");
  }

  if (existingJob) {
    input.dependencies.assertTenantScoped(input.actor, existingJob.tenantId);
  }

  ensureIdentityProviderDirectorySyncJobInput(request, existingJob);

  const state = await input.dependencies.updateState((stateToUpdate) => {
    const liveSnapshot = input.baseSnapshot ?? stateToUpdate.snapshot;
    const latestExistingJob = request.id
      ? liveSnapshot.idpDirectorySyncJobs.find((job) => job.id === request.id)
      : undefined;

    if (request.id && !latestExistingJob) {
      throw new EnterpriseRepositoryError(404, "IdP directory sync job was not found.");
    }

    if (latestExistingJob) {
      input.dependencies.assertTenantScoped(input.actor, latestExistingJob.tenantId);
    }

    ensureIdentityProviderDirectorySyncJobInput(request, latestExistingJob);

    const job = buildIdentityProviderDirectorySyncJob({
      actor: input.actor,
      adapterFromProviderName: input.dependencies.identityProviderDirectoryAdapterFromName,
      existingJob: latestExistingJob,
      hashWebhookSecret: input.dependencies.hashWebhookSecret,
      nextRosterSyncRunAt: input.dependencies.nextRosterSyncRunAt,
      request,
      webhookSecretPreview: input.dependencies.webhookSecretPreview
    });

    return applyIdentityProviderDirectorySyncJobStatePatch({
      auditEntry: input.dependencies.createAuditLogEntry(
        input.actor,
        "idp.directory_sync.scheduled",
        "idp_directory_sync_job",
        job.id,
        identityProviderDirectorySyncJobScheduledAuditMetadata(job)
      ),
      existingJob: latestExistingJob,
      job,
      state: {
        ...stateToUpdate,
        snapshot: liveSnapshot
      }
    });
  });

  return state.snapshot;
}

export function identityProviderDirectoryWebhookPayload(input: {
  users: IdpDirectoryUserRow[];
  deprovisionMissingUsers?: boolean;
}): string {
  return canonicalJson({
    deprovisionMissingUsers: Boolean(input.deprovisionMissingUsers),
    users: input.users
  });
}

function normalizedWebhookSignature(signature: string): string {
  return signature.trim().replace(/^sha256=/i, "").toLowerCase();
}

export function identityProviderDirectoryWebhookReplayKey(input: {
  jobId: string;
  payload: string;
  signature: string;
  timestamp: string;
}): string {
  return createHash("sha256")
    .update(
      canonicalJson({
        jobId: input.jobId,
        payload: input.payload,
        signature: normalizedWebhookSignature(input.signature),
        timestamp: input.timestamp
      })
    )
    .digest("hex");
}

export function verifyIdentityProviderDirectoryWebhookSignature(input: {
  job: IdentityProviderDirectorySyncJob;
  timestamp: string;
  signature: string;
  payload: string;
}): void {
  if (!input.job.webhookEnabled || !input.job.webhookSecret) {
    throw new EnterpriseRepositoryError(409, "IdP directory webhook is not configured.");
  }

  const timestampMs = Date.parse(input.timestamp);

  if (!Number.isFinite(timestampMs)) {
    throw new EnterpriseRepositoryError(400, "IdP directory webhook timestamp is invalid.");
  }

  if (Math.abs(Date.now() - timestampMs) > 10 * 60 * 1000) {
    throw new EnterpriseRepositoryError(401, "IdP directory webhook timestamp is outside the replay window.");
  }

  const providedSignature = normalizedWebhookSignature(input.signature);
  const expectedSignature = createHmac("sha256", input.job.webhookSecret)
    .update(`${input.timestamp}.${input.payload}`)
    .digest("hex");
  const provided = Buffer.from(providedSignature, "hex");
  const expected = Buffer.from(expectedSignature, "hex");

  if (provided.length !== expected.length || !timingSafeEqual(provided, expected)) {
    throw new EnterpriseRepositoryError(401, "IdP directory webhook signature is invalid.");
  }
}
