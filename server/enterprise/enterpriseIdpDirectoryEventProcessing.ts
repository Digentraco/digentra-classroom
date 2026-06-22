import type {
  AuditAction,
  AuditLogEntry,
  EnterpriseSnapshot,
  EnterpriseRole,
  IdentityProviderDirectoryEventQueueItem,
  IdentityProviderDirectoryEventRetryResult,
  IdentityProviderDirectorySyncJob,
  IdentityProviderDirectorySyncJobRunResult,
  IdentityProviderDirectorySyncResult,
  IdentityProviderDirectorySyncRun,
  IdentityProviderDirectorySyncTrigger,
  IdpDirectoryUserRow,
  RetryIdentityProviderDirectoryEventInput,
  RosterSyncFrequency,
  RunIdentityProviderDirectorySyncJobInput,
  RunIdentityProviderDirectoryWebhookInput,
  RunIdentityProviderDirectorySyncInput
} from "../../src/features/enterprise/types";
import { EnterpriseRepositoryError } from "./enterpriseErrors";
import {
  buildIdentityProviderDirectoryEvent,
  finalizeIdentityProviderDirectoryEventState,
  identityProviderDirectoryWebhookReplayKey,
  identityProviderDirectoryWebhookPayload,
  markIdentityProviderDirectoryEventProcessingState,
  verifyIdentityProviderDirectoryWebhookSignature
} from "./enterpriseIdpDirectoryEvents";
import {
  validateQueueIdentityProviderDirectoryEventInput,
  validateRetryIdentityProviderDirectoryEventInput,
  validateRunIdentityProviderDirectorySyncJobInput,
  validateRunIdentityProviderDirectoryWebhookInput
} from "./enterpriseIdentityAccessValidation";
import type { EnterpriseStateFile } from "./enterpriseStateTypes";

export interface IdentityProviderDirectoryEventProcessingActor {
  id: string;
  name: string;
  tenantId: string;
}

export interface IdentityProviderDirectoryEventProcessingDependencies<
  Actor extends IdentityProviderDirectoryEventProcessingActor
> {
  createAuditLogEntry: (
    actor: Actor,
    action: AuditAction,
    entityType: AuditLogEntry["entityType"],
    entityId?: string,
    metadata?: AuditLogEntry["metadata"]
  ) => AuditLogEntry;
  nextRosterSyncRunAt: (frequency: RosterSyncFrequency, from?: Date) => string | undefined;
  runIdentityProviderDirectorySync: (
    input: RunIdentityProviderDirectorySyncInput,
    actor: Actor
  ) => Promise<IdentityProviderDirectorySyncResult>;
  sanitizeIdentityProviderDirectorySyncJob: (
    job: IdentityProviderDirectorySyncJob
  ) => IdentityProviderDirectorySyncJob;
  updateState: (
    mutator: (state: EnterpriseStateFile) => EnterpriseStateFile
  ) => Promise<EnterpriseStateFile>;
}

export interface IdentityProviderDirectorySyncJobRunWorkflowDependencies<
  Actor extends IdentityProviderDirectoryEventProcessingActor
> extends IdentityProviderDirectoryEventProcessingDependencies<Actor> {
  assertTenantScoped: (actor: Actor, tenantId?: string) => void;
  loadState: () => Promise<EnterpriseStateFile>;
}

export interface IdentityProviderDirectoryEventRetryWorkflowDependencies<
  Actor extends IdentityProviderDirectoryEventProcessingActor
> extends IdentityProviderDirectoryEventProcessingDependencies<Actor> {
  assertTenantScoped: (actor: Actor, tenantId?: string) => void;
  loadState: () => Promise<EnterpriseStateFile>;
}

export interface QueueIdentityProviderDirectoryEventInput<
  Actor extends IdentityProviderDirectoryEventProcessingActor
> {
  actor: Actor;
  deprovisionMissingUsers: boolean;
  job: IdentityProviderDirectorySyncJob;
  trigger: IdentityProviderDirectorySyncTrigger;
  users: IdpDirectoryUserRow[];
  webhookReplayKey?: string;
  webhookTimestamp?: string;
}

export function identityProviderDirectorySyncJobStatus(
  job: IdentityProviderDirectorySyncJob,
  syncRun: IdentityProviderDirectorySyncRun
): IdentityProviderDirectorySyncJob["status"] {
  if (!job.enabled) {
    return "paused";
  }

  return syncRun.status === "blocked" ? "needs_attention" : "scheduled";
}

export function assertIdentityProviderDirectorySyncJobRunnable(
  job: IdentityProviderDirectorySyncJob
): void {
  if (!job.enabled) {
    throw new EnterpriseRepositoryError(409, "IdP directory sync job is paused.");
  }

  if (!job.sampleUsers.length) {
    throw new EnterpriseRepositoryError(409, "IdP directory sync job has no sample users to run.");
  }
}

export function identityProviderDirectoryEventQueuedAuditMetadata(
  event: IdentityProviderDirectoryEventQueueItem
): AuditLogEntry["metadata"] {
  return {
    jobId: event.jobId,
    providerName: event.providerName,
    adapter: event.adapter,
    trigger: event.trigger,
    mode: event.mode,
    userCount: event.userCount,
    payloadHash: event.payloadHash,
    webhookReplayKey: event.webhookReplayKey ?? null
  };
}

function applyIdentityProviderDirectoryEventQueuedStatePatch<
  Actor extends IdentityProviderDirectoryEventProcessingActor
>(input: {
  actor: Actor;
  createAuditLogEntry: IdentityProviderDirectoryEventProcessingDependencies<Actor>["createAuditLogEntry"];
  event: IdentityProviderDirectoryEventQueueItem;
  state: EnterpriseStateFile;
}): EnterpriseStateFile {
  return {
    ...input.state,
    snapshot: {
      ...input.state.snapshot,
      idpDirectoryEventQueue: [input.event, ...input.state.snapshot.idpDirectoryEventQueue]
    },
    auditLog: [
      input.createAuditLogEntry(
        input.actor,
        "idp.directory_event.queued",
        "idp_directory_event",
        input.event.id,
        identityProviderDirectoryEventQueuedAuditMetadata(input.event)
      ),
      ...input.state.auditLog
    ]
  };
}

export async function queueIdentityProviderDirectoryEvent<
  Actor extends IdentityProviderDirectoryEventProcessingActor
>(input: {
  dependencies: Pick<
    IdentityProviderDirectoryEventProcessingDependencies<Actor>,
    "createAuditLogEntry" | "updateState"
  >;
  eventInput: QueueIdentityProviderDirectoryEventInput<Actor>;
}): Promise<IdentityProviderDirectoryEventQueueItem> {
  const eventInput = validateQueueIdentityProviderDirectoryEventInput<Actor>(input.eventInput);
  const event = buildIdentityProviderDirectoryEvent(eventInput);

  await input.dependencies.updateState((stateToUpdate) =>
    applyIdentityProviderDirectoryEventQueuedStatePatch({
      actor: eventInput.actor,
      createAuditLogEntry: input.dependencies.createAuditLogEntry,
      event,
      state: stateToUpdate
    })
  );

  return event;
}

export async function queueIdentityProviderDirectorySyncJobRunEvent<
  Actor extends IdentityProviderDirectoryEventProcessingActor
>(input: {
  actor: Actor;
  dependencies: Pick<
    IdentityProviderDirectorySyncJobRunWorkflowDependencies<Actor>,
    "assertTenantScoped" | "createAuditLogEntry" | "updateState"
  >;
  jobId: string;
  trigger: Exclude<IdentityProviderDirectorySyncTrigger, "webhook">;
}): Promise<{
  event: IdentityProviderDirectoryEventQueueItem;
  job: IdentityProviderDirectorySyncJob;
}> {
  const request = validateRunIdentityProviderDirectorySyncJobInput({
    jobId: input.jobId,
    trigger: input.trigger
  });
  const trigger = request.trigger ?? "manual";
  let eventToProcess: IdentityProviderDirectoryEventQueueItem | undefined;
  let jobToProcess: IdentityProviderDirectorySyncJob | undefined;

  await input.dependencies.updateState((stateToUpdate) => {
    const job = stateToUpdate.snapshot.idpDirectorySyncJobs.find(
      (item) => item.id === request.jobId
    );

    if (!job) {
      throw new EnterpriseRepositoryError(404, "IdP directory sync job was not found.");
    }

    input.dependencies.assertTenantScoped(input.actor, job.tenantId);
    assertIdentityProviderDirectorySyncJobRunnable(job);

    const event = buildIdentityProviderDirectoryEvent({
      actor: input.actor,
      deprovisionMissingUsers: job.deprovisionMissingUsers,
      job,
      trigger,
      users: job.sampleUsers
    });

    eventToProcess = event;
    jobToProcess = job;

    return applyIdentityProviderDirectoryEventQueuedStatePatch({
      actor: input.actor,
      createAuditLogEntry: input.dependencies.createAuditLogEntry,
      event,
      state: stateToUpdate
    });
  });

  if (!eventToProcess || !jobToProcess) {
    throw new EnterpriseRepositoryError(404, "IdP directory sync job was not found.");
  }

  return {
    event: eventToProcess,
    job: jobToProcess
  };
}

async function returnExistingIdentityProviderDirectoryWebhookReplay(input: {
  actor: IdentityProviderDirectoryWebhookActor;
  dependencies: IdentityProviderDirectoryWebhookWorkflowDependencies;
  job: IdentityProviderDirectorySyncJob;
  replayKey: string;
}): Promise<IdentityProviderDirectorySyncJobRunResult> {
  let replayEvent: IdentityProviderDirectoryEventQueueItem | undefined;
  let replaySyncRun: IdentityProviderDirectorySyncRun | undefined;
  let replayJob: IdentityProviderDirectorySyncJob | undefined;

  const state = await input.dependencies.updateState((stateToUpdate) => {
    replayEvent = stateToUpdate.snapshot.idpDirectoryEventQueue.find(
      (event) =>
        event.jobId === input.job.id &&
        event.trigger === "webhook" &&
        event.webhookReplayKey === input.replayKey
    );

    if (!replayEvent) {
      throw new EnterpriseRepositoryError(404, "IdP directory webhook replay event was not found.");
    }

    replaySyncRun = replayEvent.syncRunId
      ? stateToUpdate.snapshot.idpDirectorySyncRuns.find(
          (syncRun) => syncRun.id === replayEvent?.syncRunId
        )
      : undefined;

    if (!replaySyncRun) {
      throw new EnterpriseRepositoryError(
        409,
        "IdP directory webhook replay is already queued or processing."
      );
    }

    replayJob =
      stateToUpdate.snapshot.idpDirectorySyncJobs.find((job) => job.id === input.job.id) ??
      input.job;

    return {
      ...stateToUpdate,
      auditLog: [
        input.dependencies.createAuditLogEntry(
          input.actor,
          "idp.directory_event.replay_ignored",
          "idp_directory_event",
          replayEvent.id,
          {
            jobId: replayEvent.jobId,
            payloadHash: replayEvent.payloadHash,
            replayKey: replayEvent.webhookReplayKey ?? null,
            status: replayEvent.status,
            syncRunId: replayEvent.syncRunId ?? null
          }
        ),
        ...stateToUpdate.auditLog
      ]
    };
  });

  if (!replayEvent || !replaySyncRun || !replayJob) {
    throw new EnterpriseRepositoryError(404, "IdP directory webhook replay event was not found.");
  }

  return {
    snapshot: state.snapshot,
    syncRun: replaySyncRun,
    job: input.dependencies.sanitizeIdentityProviderDirectorySyncJob(replayJob),
    event: replayEvent
  };
}

async function markIdentityProviderDirectoryEventProcessing<
  Actor extends IdentityProviderDirectoryEventProcessingActor
>(input: {
  actor: Actor;
  dependencies: Pick<
    IdentityProviderDirectoryEventProcessingDependencies<Actor>,
    "createAuditLogEntry" | "updateState"
  >;
  eventId: string;
}): Promise<IdentityProviderDirectoryEventQueueItem> {
  let nextEvent: IdentityProviderDirectoryEventQueueItem | undefined;
  const now = new Date().toISOString();

  await input.dependencies.updateState((stateToUpdate) => {
    const existing = stateToUpdate.snapshot.idpDirectoryEventQueue.find(
      (event) => event.id === input.eventId
    );

    if (!existing) {
      throw new EnterpriseRepositoryError(404, "IdP directory event was not found.");
    }

    if (existing.tenantId !== input.actor.tenantId) {
      throw new EnterpriseRepositoryError(
        403,
        "Requested record does not belong to the active tenant."
      );
    }

    if (existing.status === "completed") {
      throw new EnterpriseRepositoryError(409, "Completed IdP directory events cannot be retried.");
    }

    const liveJob = stateToUpdate.snapshot.idpDirectorySyncJobs.find(
      (job) => job.id === existing.jobId
    );

    if (!liveJob) {
      throw new EnterpriseRepositoryError(404, "IdP directory sync job was not found.");
    }

    if (!liveJob.enabled) {
      throw new EnterpriseRepositoryError(409, "IdP directory sync job is paused.");
    }

    nextEvent = markIdentityProviderDirectoryEventProcessingState(existing, now);

    return {
      ...stateToUpdate,
      snapshot: {
        ...stateToUpdate.snapshot,
        idpDirectoryEventQueue: stateToUpdate.snapshot.idpDirectoryEventQueue.map((event) =>
          event.id === input.eventId ? nextEvent as IdentityProviderDirectoryEventQueueItem : event
        )
      },
      auditLog: [
        ...(nextEvent.attempts > 1
          ? [
              input.dependencies.createAuditLogEntry(
                input.actor,
                "idp.directory_event.retried",
                "idp_directory_event",
                input.eventId,
                {
                  jobId: nextEvent.jobId,
                  attempt: nextEvent.attempts,
                  maxAttempts: nextEvent.maxAttempts
                }
              )
            ]
          : []),
        ...stateToUpdate.auditLog
      ]
    };
  });

  if (!nextEvent) {
    throw new EnterpriseRepositoryError(404, "IdP directory event was not found.");
  }

  return nextEvent;
}

async function finalizeIdentityProviderDirectoryEvent<
  Actor extends IdentityProviderDirectoryEventProcessingActor
>(input: {
  actor: Actor;
  dependencies: Pick<
    IdentityProviderDirectoryEventProcessingDependencies<Actor>,
    "createAuditLogEntry" | "updateState"
  >;
  errorMessage?: string;
  eventId: string;
  syncRun?: IdentityProviderDirectorySyncRun;
}): Promise<{ snapshot: EnterpriseSnapshot; event: IdentityProviderDirectoryEventQueueItem }> {
  let finalizedEvent: IdentityProviderDirectoryEventQueueItem | undefined;
  const now = new Date().toISOString();
  const state = await input.dependencies.updateState((stateToUpdate) => {
    const existing = stateToUpdate.snapshot.idpDirectoryEventQueue.find(
      (event) => event.id === input.eventId
    );

    if (!existing) {
      throw new EnterpriseRepositoryError(404, "IdP directory event was not found.");
    }

    finalizedEvent = finalizeIdentityProviderDirectoryEventState({
      event: existing,
      now,
      syncRun: input.syncRun,
      errorMessage: input.errorMessage
    });

    return {
      ...stateToUpdate,
      snapshot: {
        ...stateToUpdate.snapshot,
        idpDirectoryEventQueue: stateToUpdate.snapshot.idpDirectoryEventQueue.map((event) =>
          event.id === input.eventId ? finalizedEvent as IdentityProviderDirectoryEventQueueItem : event
        )
      },
      auditLog: [
        ...(finalizedEvent.status === "dead_letter"
          ? [
              input.dependencies.createAuditLogEntry(
                input.actor,
                "idp.directory_event.dead_lettered",
                "idp_directory_event",
                input.eventId,
                {
                  jobId: finalizedEvent.jobId,
                  syncRunId: finalizedEvent.syncRunId ?? null,
                  attempts: finalizedEvent.attempts,
                  maxAttempts: finalizedEvent.maxAttempts,
                  error: finalizedEvent.lastError ?? "Directory event processing failed."
                }
              )
            ]
          : []),
        ...stateToUpdate.auditLog
      ]
    };
  });

  if (!finalizedEvent) {
    throw new EnterpriseRepositoryError(404, "IdP directory event was not found.");
  }

  return {
    snapshot: state.snapshot,
    event: finalizedEvent
  };
}

async function updateIdentityProviderDirectorySyncJobAfterRun<
  Actor extends IdentityProviderDirectoryEventProcessingActor
>(input: {
  actor: Actor;
  dependencies: Pick<
    IdentityProviderDirectoryEventProcessingDependencies<Actor>,
    "createAuditLogEntry" | "nextRosterSyncRunAt" | "updateState"
  >;
  jobId: string;
  syncRun: IdentityProviderDirectorySyncRun;
  webhookReceived?: boolean;
}): Promise<{ snapshot: EnterpriseSnapshot; job: IdentityProviderDirectorySyncJob }> {
  const completedAt = input.syncRun.appliedAt ?? input.syncRun.createdAt;
  const state = await input.dependencies.updateState((stateToUpdate) => {
    const existingJob = stateToUpdate.snapshot.idpDirectorySyncJobs.find(
      (job) => job.id === input.jobId
    );

    if (!existingJob) {
      throw new EnterpriseRepositoryError(404, "IdP directory sync job was not found.");
    }

    return {
      ...stateToUpdate,
      snapshot: {
        ...stateToUpdate.snapshot,
        idpDirectorySyncJobs: stateToUpdate.snapshot.idpDirectorySyncJobs.map((job) =>
          job.id === input.jobId
            ? {
                ...job,
                status: identityProviderDirectorySyncJobStatus(job, input.syncRun),
                lastRunAt: completedAt,
                lastRunStatus: input.syncRun.status,
                nextRunAt:
                  job.enabled && job.frequency !== "manual"
                    ? input.dependencies.nextRosterSyncRunAt(job.frequency, new Date(completedAt))
                    : undefined,
                updatedAt: completedAt
              }
            : job
        )
      },
      auditLog: [
        ...(input.webhookReceived
          ? [
              input.dependencies.createAuditLogEntry(
                input.actor,
                "idp.directory_sync.webhook_received",
                "idp_directory_sync_job",
                input.jobId,
                {
                  syncRunId: input.syncRun.id,
                  providerName: input.syncRun.providerName,
                  status: input.syncRun.status,
                  usersSeen: input.syncRun.summary.usersSeen,
                  errors: input.syncRun.summary.errors
                }
              )
            ]
          : []),
        ...stateToUpdate.auditLog
      ]
    };
  });
  const job = state.snapshot.idpDirectorySyncJobs.find((item) => item.id === input.jobId);

  if (!job) {
    throw new EnterpriseRepositoryError(404, "IdP directory sync job was not found.");
  }

  return { snapshot: state.snapshot, job };
}

export async function processIdentityProviderDirectoryEvent<
  Actor extends IdentityProviderDirectoryEventProcessingActor
>(input: {
  actor: Actor;
  dependencies: IdentityProviderDirectoryEventProcessingDependencies<Actor>;
  eventId: string;
  job: IdentityProviderDirectorySyncJob;
  webhookReceived?: boolean;
}): Promise<IdentityProviderDirectoryEventRetryResult> {
  const processingEvent = await markIdentityProviderDirectoryEventProcessing({
    actor: input.actor,
    dependencies: input.dependencies,
    eventId: input.eventId
  });

  try {
    const result = await input.dependencies.runIdentityProviderDirectorySync(
      {
        providerName: processingEvent.providerName,
        adapter: processingEvent.adapter,
        mode: processingEvent.mode,
        users: processingEvent.users,
        deprovisionMissingUsers: processingEvent.deprovisionMissingUsers,
        jobId: processingEvent.jobId,
        trigger: processingEvent.trigger
      },
      input.actor
    );
    const updatedJob = await updateIdentityProviderDirectorySyncJobAfterRun({
      actor: input.actor,
      dependencies: input.dependencies,
      jobId: input.job.id,
      syncRun: result.syncRun,
      webhookReceived: input.webhookReceived
    });
    const finalized = await finalizeIdentityProviderDirectoryEvent({
      actor: input.actor,
      dependencies: input.dependencies,
      eventId: processingEvent.id,
      syncRun: result.syncRun
    });
    const job =
      finalized.snapshot.idpDirectorySyncJobs.find((item) => item.id === input.job.id) ??
      updatedJob.job;

    return {
      snapshot: finalized.snapshot,
      event: finalized.event,
      syncRun: result.syncRun,
      job: input.dependencies.sanitizeIdentityProviderDirectorySyncJob(job)
    };
  } catch (error) {
    const finalized = await finalizeIdentityProviderDirectoryEvent({
      actor: input.actor,
      dependencies: input.dependencies,
      eventId: processingEvent.id,
      errorMessage: error instanceof Error ? error.message : "Directory event processing failed."
    });
    throw new EnterpriseRepositoryError(
      409,
      `${finalized.event.lastError ?? "Directory event processing failed."} Event ${finalized.event.id} is ${finalized.event.status}.`
    );
  }
}

export async function runIdentityProviderDirectoryEventRetryWorkflow<
  Actor extends IdentityProviderDirectoryEventProcessingActor
>(input: {
  actor: Actor;
  dependencies: IdentityProviderDirectoryEventRetryWorkflowDependencies<Actor>;
  request: RetryIdentityProviderDirectoryEventInput;
}): Promise<IdentityProviderDirectoryEventRetryResult> {
  const request = validateRetryIdentityProviderDirectoryEventInput(input.request);
  const currentState = await input.dependencies.loadState();
  const event = currentState.snapshot.idpDirectoryEventQueue.find(
    (item) => item.id === request.eventId
  );

  if (!event) {
    throw new EnterpriseRepositoryError(404, "IdP directory event was not found.");
  }

  input.dependencies.assertTenantScoped(input.actor, event.tenantId);

  if (event.status === "completed") {
    throw new EnterpriseRepositoryError(409, "Completed IdP directory events cannot be retried.");
  }

  const job = currentState.snapshot.idpDirectorySyncJobs.find(
    (item) => item.id === event.jobId
  );

  if (!job) {
    throw new EnterpriseRepositoryError(404, "IdP directory sync job was not found.");
  }

  if (!job.enabled) {
    throw new EnterpriseRepositoryError(409, "IdP directory sync job is paused.");
  }

  return processIdentityProviderDirectoryEvent({
    actor: input.actor,
    dependencies: input.dependencies,
    eventId: event.id,
    job
  });
}

export interface IdentityProviderDirectoryWebhookActor
  extends IdentityProviderDirectoryEventProcessingActor {
  roles: EnterpriseRole[];
}

export interface IdentityProviderDirectoryWebhookWorkflowDependencies
  extends IdentityProviderDirectoryEventProcessingDependencies<IdentityProviderDirectoryWebhookActor> {
  loadState: () => Promise<EnterpriseStateFile>;
}

export function identityProviderDirectorySyncJobRunResult(input: {
  job: IdentityProviderDirectorySyncJob;
  processed: IdentityProviderDirectoryEventRetryResult;
}): IdentityProviderDirectorySyncJobRunResult {
  return {
    snapshot: input.processed.snapshot,
    syncRun: input.processed.syncRun as IdentityProviderDirectorySyncRun,
    job: input.processed.job as IdentityProviderDirectorySyncJob,
    event: input.processed.event
  };
}

export async function runIdentityProviderDirectorySyncJobWorkflow<
  Actor extends IdentityProviderDirectoryEventProcessingActor
>(input: {
  actor: Actor;
  dependencies: IdentityProviderDirectorySyncJobRunWorkflowDependencies<Actor>;
  request: RunIdentityProviderDirectorySyncJobInput;
}): Promise<IdentityProviderDirectorySyncJobRunResult> {
  const request = validateRunIdentityProviderDirectorySyncJobInput(input.request);
  const currentState = await input.dependencies.loadState();
  const job = currentState.snapshot.idpDirectorySyncJobs.find(
    (item) => item.id === request.jobId
  );

  if (!job) {
    throw new EnterpriseRepositoryError(404, "IdP directory sync job was not found.");
  }

  input.dependencies.assertTenantScoped(input.actor, job.tenantId);
  assertIdentityProviderDirectorySyncJobRunnable(job);

  const queued = await queueIdentityProviderDirectorySyncJobRunEvent({
    actor: input.actor,
    dependencies: input.dependencies,
    jobId: request.jobId,
    trigger: request.trigger ?? "manual"
  });
  const processed = await processIdentityProviderDirectoryEvent({
    actor: input.actor,
    dependencies: input.dependencies,
    eventId: queued.event.id,
    job: queued.job
  });

  return identityProviderDirectorySyncJobRunResult({
    job: queued.job,
    processed
  });
}

export async function runIdentityProviderDirectoryWebhookWorkflow(input: {
  dependencies: IdentityProviderDirectoryWebhookWorkflowDependencies;
  request: RunIdentityProviderDirectoryWebhookInput;
}): Promise<IdentityProviderDirectorySyncJobRunResult> {
  const request = validateRunIdentityProviderDirectoryWebhookInput(input.request);
  const currentState = await input.dependencies.loadState();
  const job = currentState.snapshot.idpDirectorySyncJobs.find(
    (item) => item.id === request.jobId
  );

  if (!job) {
    throw new EnterpriseRepositoryError(404, "IdP directory sync job was not found.");
  }

  if (!job.enabled) {
    throw new EnterpriseRepositoryError(409, "IdP directory sync job is paused.");
  }

  const payload = identityProviderDirectoryWebhookPayload({
    users: request.users,
    deprovisionMissingUsers: request.deprovisionMissingUsers ?? job.deprovisionMissingUsers
  });
  verifyIdentityProviderDirectoryWebhookSignature({
    job,
    timestamp: request.timestamp,
    signature: request.signature,
    payload
  });

  const actor: IdentityProviderDirectoryWebhookActor = {
    id: `idp_webhook_${job.id}`,
    tenantId: job.tenantId,
    name: `${job.providerName} webhook`,
    roles: ["school_admin"]
  };
  const replayKey = identityProviderDirectoryWebhookReplayKey({
    jobId: job.id,
    payload,
    signature: request.signature,
    timestamp: request.timestamp
  });

  if (
    currentState.snapshot.idpDirectoryEventQueue.some(
      (event) =>
        event.jobId === job.id &&
        event.trigger === "webhook" &&
        event.webhookReplayKey === replayKey
    )
  ) {
    return returnExistingIdentityProviderDirectoryWebhookReplay({
      actor,
      dependencies: input.dependencies,
      job,
      replayKey
    });
  }

  const event = await queueIdentityProviderDirectoryEvent({
    dependencies: {
      createAuditLogEntry: input.dependencies.createAuditLogEntry,
      updateState: input.dependencies.updateState
    },
    eventInput: {
      job,
      trigger: "webhook",
      users: request.users,
      deprovisionMissingUsers: request.deprovisionMissingUsers ?? job.deprovisionMissingUsers,
      actor,
      webhookReplayKey: replayKey,
      webhookTimestamp: request.timestamp
    }
  });
  const processed = await processIdentityProviderDirectoryEvent({
    eventId: event.id,
    job,
    actor,
    dependencies: input.dependencies,
    webhookReceived: true
  });

  return identityProviderDirectorySyncJobRunResult({ job, processed });
}
