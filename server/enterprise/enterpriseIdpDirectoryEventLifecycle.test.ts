import { createHmac } from "crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type {
  AuditLogEntry,
  EnterpriseSnapshot,
  IdentityProviderDirectoryEventQueueItem,
  IdentityProviderDirectorySyncJob,
  IdentityProviderDirectorySyncRun,
  RetryIdentityProviderDirectoryEventInput,
  RunIdentityProviderDirectorySyncJobInput,
  RunIdentityProviderDirectoryWebhookInput,
  UpsertIdentityProviderDirectorySyncJobInput
} from "../../src/features/enterprise/types";
import type { EnterpriseStateFile } from "./enterpriseStateTypes";
import { EnterpriseRepositoryError } from "./enterpriseErrors";
import {
  finalizeIdentityProviderDirectoryEventState,
  identityProviderDirectoryWebhookPayload,
  identityProviderDirectoryWebhookReplayKey,
  markIdentityProviderDirectoryEventProcessingState,
  normalizeIdentityProviderDirectoryEventQueue,
  normalizeIdentityProviderDirectorySyncJobs,
  runIdentityProviderDirectorySyncJobUpsertWorkflow
} from "./enterpriseIdpDirectoryEvents";
import {
  processIdentityProviderDirectoryEvent,
  queueIdentityProviderDirectoryEvent,
  queueIdentityProviderDirectorySyncJobRunEvent,
  runIdentityProviderDirectoryEventRetryWorkflow,
  runIdentityProviderDirectorySyncJobWorkflow,
  runIdentityProviderDirectoryWebhookWorkflow
} from "./enterpriseIdpDirectoryEventProcessing";

const now = "2026-06-15T12:00:00.000Z";

function event(
  overrides: Partial<IdentityProviderDirectoryEventQueueItem> = {}
): IdentityProviderDirectoryEventQueueItem {
  return {
    adapter: "microsoft_entra",
    attempts: 1,
    createdAt: "2026-06-15T10:00:00.000Z",
    deprovisionMissingUsers: true,
    id: "idp_event_unit",
    jobId: "idp_job_unit",
    maxAttempts: 3,
    mode: "apply",
    payloadHash: "payload_hash_unit",
    providerName: "Microsoft Entra",
    status: "retrying",
    tenantId: "tenant_unit",
    trigger: "webhook",
    updatedAt: "2026-06-15T10:05:00.000Z",
    userCount: 1,
    users: [
      {
        email: "teacher@school.example",
        status: "active"
      }
    ],
    ...overrides
  };
}

function syncRun(overrides: Partial<IdentityProviderDirectorySyncRun> = {}): IdentityProviderDirectorySyncRun {
  return {
    createdAt: now,
    id: "idp_run_unit",
    issues: [],
    jobId: "idp_job_unit",
    mode: "apply",
    providerName: "Microsoft Entra",
    requestedById: "user_unit",
    requestedByName: "Unit Admin",
    status: "completed",
    summary: {
      errors: 0,
      staffToCreate: 1,
      staffToDeprovision: 0,
      staffToUpdate: 0,
      sessionsToRevoke: 0,
      skipped: 0,
      usersSeen: 1,
      warnings: 0
    },
    tenantId: "tenant_unit",
    trigger: "webhook",
    ...overrides
  };
}

function job(overrides: Partial<IdentityProviderDirectorySyncJob> = {}): IdentityProviderDirectorySyncJob {
  return {
    adapter: "microsoft_entra",
    deprovisionMissingUsers: false,
    enabled: true,
    frequency: "manual",
    id: "idp_job_unit",
    mode: "dry_run",
    providerName: "Microsoft Entra",
    sampleUsers: [],
    status: "scheduled",
    tenantId: "tenant_unit",
    updatedAt: "2026-06-15T10:00:00.000Z",
    webhookEnabled: false,
    webhookSecretConfigured: false,
    ...overrides
  };
}

describe("enterprise IdP directory event lifecycle", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(now));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("marks retryable events as processing and increments attempts", () => {
    const processing = markIdentityProviderDirectoryEventProcessingState(
      event({
        attempts: 1,
        nextAttemptAt: "2026-06-15T11:00:00.000Z"
      }),
      now
    );

    expect(processing).toMatchObject({
      attempts: 2,
      nextAttemptAt: undefined,
      status: "processing",
      updatedAt: now
    });
  });

  it("rejects retries for completed events", () => {
    expect(() =>
      markIdentityProviderDirectoryEventProcessingState(
        event({
          status: "completed"
        }),
        now
      )
    ).toThrow(EnterpriseRepositoryError);
  });

  it("finalizes successful sync runs as completed events", () => {
    const finalized = finalizeIdentityProviderDirectoryEventState({
      event: event({
        attempts: 2,
        lastError: "Previous failure",
        status: "processing"
      }),
      now,
      syncRun: syncRun()
    });

    expect(finalized).toMatchObject({
      completedAt: now,
      lastError: undefined,
      nextAttemptAt: undefined,
      status: "completed",
      syncRunId: "idp_run_unit",
      updatedAt: now
    });
  });

  it("keeps blocked runs retryable until attempts are exhausted", () => {
    const finalized = finalizeIdentityProviderDirectoryEventState({
      event: event({
        attempts: 2,
        status: "processing"
      }),
      now,
      syncRun: syncRun({
        status: "blocked",
        summary: {
          ...syncRun().summary,
          errors: 2
        }
      })
    });

    expect(finalized.status).toBe("retrying");
    expect(finalized.lastError).toBe("2 validation error(s) blocked directory sync.");
    expect(finalized.nextAttemptAt).toBe("2026-06-15T12:10:00.000Z");
  });

  it("dead-letters failed events when max attempts are reached", () => {
    const finalized = finalizeIdentityProviderDirectoryEventState({
      event: event({
        attempts: 3,
        maxAttempts: 3,
        status: "processing"
      }),
      errorMessage: "Directory provider rejected payload.",
      now
    });

    expect(finalized).toMatchObject({
      deadLetteredAt: now,
      lastError: "Directory provider rejected payload.",
      nextAttemptAt: undefined,
      status: "dead_letter",
      updatedAt: now
    });
  });

  it("normalizes queued event defaults and payload hashes for loaded state", () => {
    const [normalized] = normalizeIdentityProviderDirectoryEventQueue({
      adapterFromProviderName: (providerName) =>
        providerName.toLowerCase().includes("google") ? "google_workspace" : "microsoft_entra",
      events: [
        event({
          adapter: undefined as unknown as IdentityProviderDirectoryEventQueueItem["adapter"],
          attempts: undefined as unknown as number,
          createdAt: "",
          maxAttempts: undefined as unknown as number,
          payloadHash: undefined as unknown as string,
          providerName: "Google Workspace",
          status: undefined as unknown as IdentityProviderDirectoryEventQueueItem["status"],
          tenantId: undefined as unknown as string,
          trigger: undefined as unknown as IdentityProviderDirectoryEventQueueItem["trigger"],
          updatedAt: "",
          userCount: undefined as unknown as number
        })
      ],
      now,
      tenantId: "tenant_unit"
    });

    expect(normalized).toMatchObject({
      adapter: "google_workspace",
      attempts: 0,
      createdAt: now,
      maxAttempts: 3,
      mode: "apply",
      status: "queued",
      tenantId: "tenant_unit",
      trigger: "scheduled",
      updatedAt: now,
      userCount: 1
    });
    expect(normalized.payloadHash).toHaveLength(64);
  });

  it("normalizes sync job defaults and derives webhook secret metadata", () => {
    const [normalized] = normalizeIdentityProviderDirectorySyncJobs({
      adapterFromProviderName: (providerName) =>
        providerName.toLowerCase().includes("google") ? "google_workspace" : "microsoft_entra",
      hashWebhookSecret: (secret) => `hash:${secret}`,
      jobs: [
        job({
          adapter: undefined as unknown as IdentityProviderDirectorySyncJob["adapter"],
          deprovisionMissingUsers: undefined as unknown as boolean,
          frequency: undefined as unknown as IdentityProviderDirectorySyncJob["frequency"],
          mode: undefined as unknown as IdentityProviderDirectorySyncJob["mode"],
          providerName: "Google Workspace",
          sampleUsers: undefined as unknown as IdentityProviderDirectorySyncJob["sampleUsers"],
          status: undefined as unknown as IdentityProviderDirectorySyncJob["status"],
          tenantId: undefined,
          updatedAt: "",
          webhookEnabled: undefined as unknown as boolean,
          webhookSecret: "super-secret",
          webhookSecretConfigured: false,
          webhookSecretHash: undefined,
          webhookSecretPreview: undefined
        })
      ],
      now,
      tenantId: "tenant_unit",
      webhookSecretPreview: (secret) => `${secret.slice(0, 5)}...`
    });

    expect(normalized).toMatchObject({
      adapter: "google_workspace",
      deprovisionMissingUsers: false,
      frequency: "daily",
      mode: "dry_run",
      sampleUsers: [],
      status: "scheduled",
      tenantId: "tenant_unit",
      updatedAt: now,
      webhookEnabled: false,
      webhookSecretConfigured: true,
      webhookSecretHash: "hash:super-secret",
      webhookSecretPreview: "super..."
    });
  });

  it("runs sync job upsert workflow with webhook metadata and audit", async () => {
    const actor = {
      id: "admin_unit",
      name: "Admin Unit",
      tenantId: "tenant_unit"
    };
    let state: EnterpriseStateFile = {
      auditLog: [],
      schemaVersion: 1,
      snapshot: {
        idpDirectorySyncJobs: [],
        tenant: {
          id: "tenant_unit"
        }
      } as unknown as EnterpriseSnapshot,
      updatedAt: now
    };

    const result = await runIdentityProviderDirectorySyncJobUpsertWorkflow({
      actor,
      dependencies: {
        assertTenantScoped: (scopedActor, tenantId) => {
          expect(scopedActor).toBe(actor);
          if (tenantId) {
            expect(tenantId).toBe(actor.tenantId);
          }
        },
        createAuditLogEntry: (
          auditActor,
          action,
          entityType,
          entityId,
          metadata
        ): AuditLogEntry => ({
          action,
          actorId: auditActor.id,
          actorName: auditActor.name,
          actorRoles: ["school_admin"],
          createdAt: now,
          entityId,
          entityType,
          id: "audit_idp_job_upsert",
          metadata,
          tenantId: auditActor.tenantId
        }),
        hashWebhookSecret: (secret) => `hash:${secret}`,
        identityProviderDirectoryAdapterFromName: () => "google_workspace",
        loadState: async () => state,
        nextRosterSyncRunAt: () => "2026-06-16T12:00:00.000Z",
        updateState: async (mutator) => {
          state = mutator(state);
          return state;
        },
        webhookSecretPreview: (secret) => `${secret.slice(0, 4)}...`
      },
      request: {
        deprovisionMissingUsers: true,
        enabled: true,
        frequency: "daily",
        mode: "apply",
        providerName: "Google Workspace",
        sampleUsers: [
          {
            email: "teacher@school.example",
            status: "active"
          }
        ],
        webhookEnabled: true,
        webhookSecret: "super-secret"
      }
    });

    expect(result.idpDirectorySyncJobs[0]).toMatchObject({
      adapter: "google_workspace",
      deprovisionMissingUsers: true,
      enabled: true,
      frequency: "daily",
      mode: "apply",
      nextRunAt: "2026-06-16T12:00:00.000Z",
      providerName: "Google Workspace",
      status: "scheduled",
      webhookEnabled: true,
      webhookSecretConfigured: true,
      webhookSecretHash: "hash:super-secret",
      webhookSecretPreview: "supe..."
    });
    expect(state.auditLog[0]).toMatchObject({
      action: "idp.directory_sync.scheduled",
      entityType: "idp_directory_sync_job",
      metadata: {
        adapter: "google_workspace",
        deprovisionMissingUsers: true,
        enabled: true,
        frequency: "daily",
        mode: "apply",
        providerName: "Google Workspace",
        webhookEnabled: true,
        webhookSecretConfigured: true
      }
    });
  });

  it("rejects malformed IdP sync job upserts before state access", async () => {
    const actor = {
      id: "admin_unit",
      name: "Admin Unit",
      tenantId: "tenant_unit"
    };
    const loadState = vi.fn(async () => {
      throw new Error("loadState should not run for invalid IdP sync job input");
    });
    const updateState = vi.fn(async () => {
      throw new Error("updateState should not run for invalid IdP sync job input");
    });

    await expect(
      runIdentityProviderDirectorySyncJobUpsertWorkflow({
        actor,
        dependencies: {
          assertTenantScoped: vi.fn(),
          createAuditLogEntry: vi.fn(),
          hashWebhookSecret: vi.fn(),
          identityProviderDirectoryAdapterFromName: vi.fn(),
          loadState,
          nextRosterSyncRunAt: vi.fn(),
          updateState,
          webhookSecretPreview: vi.fn()
        },
        request: {
          enabled: true,
          frequency: "daily",
          mode: "apply",
          providerName: "Google\u0000Workspace",
          sampleUsers: [
            {
              email: "teacher@school.example",
              status: "active",
              unsafe: "extra"
            }
          ],
          webhookEnabled: true,
          webhookSecret: "short"
        } as unknown as UpsertIdentityProviderDirectorySyncJobInput
      })
    ).rejects.toMatchObject({ status: 400 });

    expect(loadState).not.toHaveBeenCalled();
    expect(updateState).not.toHaveBeenCalled();
  });

  it("upserts sync jobs from the authoritative base snapshot when file state is stale", async () => {
    const actor = {
      id: "admin_unit",
      name: "Admin Unit",
      tenantId: "tenant_unit"
    };
    let state: EnterpriseStateFile = {
      auditLog: [],
      schemaVersion: 1,
      snapshot: {
        idpDirectorySyncJobs: [],
        tenant: {
          id: "tenant_unit"
        }
      } as unknown as EnterpriseSnapshot,
      updatedAt: now
    };
    const baseSnapshot = {
      idpDirectorySyncJobs: [
        job({
          webhookEnabled: true,
          webhookSecret: "existing-secret",
          webhookSecretConfigured: true
        })
      ],
      tenant: {
        id: "tenant_unit"
      }
    } as unknown as EnterpriseSnapshot;

    const result = await runIdentityProviderDirectorySyncJobUpsertWorkflow({
      actor,
      baseSnapshot,
      dependencies: {
        assertTenantScoped: (scopedActor, tenantId) => {
          expect(scopedActor).toBe(actor);
          if (tenantId) {
            expect(tenantId).toBe(actor.tenantId);
          }
        },
        createAuditLogEntry: (
          auditActor,
          action,
          entityType,
          entityId,
          metadata
        ): AuditLogEntry => ({
          action,
          actorId: auditActor.id,
          actorName: auditActor.name,
          actorRoles: ["school_admin"],
          createdAt: now,
          entityId,
          entityType,
          id: "audit_idp_job_base_snapshot",
          metadata,
          tenantId: auditActor.tenantId
        }),
        hashWebhookSecret: (secret) => `hash:${secret}`,
        identityProviderDirectoryAdapterFromName: () => "google_workspace",
        loadState: async () => state,
        nextRosterSyncRunAt: () => "2026-06-16T12:00:00.000Z",
        updateState: async (mutator) => {
          state = mutator(state);
          return state;
        },
        webhookSecretPreview: (secret) => `${secret.slice(0, 4)}...`
      },
      request: {
        deprovisionMissingUsers: false,
        enabled: true,
        frequency: "daily",
        id: "idp_job_unit",
        mode: "apply",
        providerName: "Google Workspace",
        sampleUsers: [
          {
            email: "teacher@school.example",
            status: "active"
          }
        ],
        webhookEnabled: true
      }
    });

    expect(result.idpDirectorySyncJobs[0]).toMatchObject({
      id: "idp_job_unit",
      providerName: "Google Workspace",
      webhookEnabled: true,
      webhookSecretConfigured: true,
      webhookSecretHash: "hash:existing-secret"
    });
    expect(state.snapshot.idpDirectorySyncJobs[0]).toMatchObject({
      id: "idp_job_unit",
      webhookSecretHash: "hash:existing-secret"
    });
  });

  it("processes directory events and updates the source sync job", async () => {
    const actor = {
      id: "admin_unit",
      name: "Admin Unit",
      tenantId: "tenant_unit"
    };
    let state: EnterpriseStateFile = {
      auditLog: [],
      schemaVersion: 1,
      snapshot: {
        idpDirectoryEventQueue: [
          event({
            attempts: 0,
            status: "queued"
          })
        ],
        idpDirectorySyncJobs: [
          job({
            frequency: "daily"
          })
        ],
        tenant: {
          id: "tenant_unit"
        }
      } as unknown as EnterpriseSnapshot,
      updatedAt: now
    };
    const completedRun = syncRun({
      appliedAt: "2026-06-15T12:30:00.000Z"
    });

    const result = await processIdentityProviderDirectoryEvent({
      actor,
      dependencies: {
        createAuditLogEntry: (
          auditActor,
          action,
          entityType,
          entityId,
          metadata
        ): AuditLogEntry => ({
          action,
          actorId: auditActor.id,
          actorName: auditActor.name,
          actorRoles: ["school_admin"],
          createdAt: now,
          entityId,
          entityType,
          id: `audit_${action}`,
          metadata,
          tenantId: auditActor.tenantId
        }),
        nextRosterSyncRunAt: () => "2026-06-16T12:30:00.000Z",
        runIdentityProviderDirectorySync: async (request, syncActor) => {
          expect(syncActor).toBe(actor);
          expect(request).toMatchObject({
            adapter: "microsoft_entra",
            deprovisionMissingUsers: true,
            jobId: "idp_job_unit",
            mode: "apply",
            providerName: "Microsoft Entra",
            trigger: "webhook"
          });
          return {
            snapshot: state.snapshot,
            syncRun: completedRun
          };
        },
        sanitizeIdentityProviderDirectorySyncJob: (syncJob) => ({
          ...syncJob,
          webhookSecret: undefined
        }),
        updateState: async (mutator) => {
          state = mutator(state);
          return state;
        }
      },
      eventId: "idp_event_unit",
      job: state.snapshot.idpDirectorySyncJobs[0]
    });

    expect(result.event).toMatchObject({
      attempts: 1,
      completedAt: expect.any(String),
      status: "completed",
      syncRunId: "idp_run_unit"
    });
    expect(result.job).toMatchObject({
      id: "idp_job_unit",
      lastRunAt: "2026-06-15T12:30:00.000Z",
      lastRunStatus: "completed",
      nextRunAt: "2026-06-16T12:30:00.000Z",
      status: "scheduled"
    });
  });

  it("retries IdP directory events through workflow and records retry audit", async () => {
    const actor = {
      id: "admin_unit",
      name: "Admin Unit",
      tenantId: "tenant_unit"
    };
    let state: EnterpriseStateFile = {
      auditLog: [],
      schemaVersion: 1,
      snapshot: {
        idpDirectoryEventQueue: [
          event({
            attempts: 1,
            status: "retrying"
          })
        ],
        idpDirectorySyncJobs: [
          job({
            frequency: "daily"
          })
        ],
        tenant: {
          id: "tenant_unit"
        }
      } as unknown as EnterpriseSnapshot,
      updatedAt: now
    };
    const completedRun = syncRun({
      appliedAt: "2026-06-15T12:30:00.000Z"
    });

    const result = await runIdentityProviderDirectoryEventRetryWorkflow({
      actor,
      dependencies: {
        assertTenantScoped: (scopedActor, tenantId) => {
          expect(scopedActor).toBe(actor);
          expect(tenantId).toBe(actor.tenantId);
        },
        createAuditLogEntry: (
          auditActor,
          action,
          entityType,
          entityId,
          metadata
        ): AuditLogEntry => ({
          action,
          actorId: auditActor.id,
          actorName: auditActor.name,
          actorRoles: ["school_admin"],
          createdAt: now,
          entityId,
          entityType,
          id: `audit_${action}`,
          metadata,
          tenantId: auditActor.tenantId
        }),
        loadState: async () => state,
        nextRosterSyncRunAt: () => "2026-06-16T12:30:00.000Z",
        runIdentityProviderDirectorySync: async (request, syncActor) => {
          expect(syncActor).toBe(actor);
          expect(request).toMatchObject({
            jobId: "idp_job_unit",
            providerName: "Microsoft Entra",
            trigger: "webhook"
          });
          return {
            snapshot: state.snapshot,
            syncRun: completedRun
          };
        },
        sanitizeIdentityProviderDirectorySyncJob: (syncJob) => ({
          ...syncJob,
          webhookSecret: undefined
        }),
        updateState: async (mutator) => {
          state = mutator(state);
          return state;
        }
      },
      request: {
        eventId: "idp_event_unit"
      }
    });

    expect(result.event).toMatchObject({
      attempts: 2,
      status: "completed",
      syncRunId: "idp_run_unit"
    });
    expect(result.job).toMatchObject({
      id: "idp_job_unit",
      lastRunStatus: "completed",
      webhookSecret: undefined
    });
    expect(state.auditLog.map((entry) => entry.action)).toContain(
      "idp.directory_event.retried"
    );
  });

  it("rejects malformed IdP event retry input before state access", async () => {
    const actor = {
      id: "admin_unit",
      name: "Admin Unit",
      tenantId: "tenant_unit"
    };
    const loadState = vi.fn(async () => {
      throw new Error("loadState should not run for invalid IdP event retry input");
    });
    const updateState = vi.fn(async () => {
      throw new Error("updateState should not run for invalid IdP event retry input");
    });

    await expect(
      runIdentityProviderDirectoryEventRetryWorkflow({
        actor,
        dependencies: {
          assertTenantScoped: vi.fn(),
          createAuditLogEntry: vi.fn(),
          loadState,
          nextRosterSyncRunAt: vi.fn(),
          runIdentityProviderDirectorySync: vi.fn(),
          sanitizeIdentityProviderDirectorySyncJob: vi.fn(),
          updateState
        },
        request: {
          eventId: "../idp_event_unit"
        } as unknown as RetryIdentityProviderDirectoryEventInput
      })
    ).rejects.toMatchObject({ status: 400 });

    expect(loadState).not.toHaveBeenCalled();
    expect(updateState).not.toHaveBeenCalled();
  });

  it("rejects event retries when the live sync job is paused before processing", async () => {
    const actor = {
      id: "admin_unit",
      name: "Admin Unit",
      tenantId: "tenant_unit"
    };
    let state: EnterpriseStateFile = {
      auditLog: [],
      schemaVersion: 1,
      snapshot: {
        idpDirectoryEventQueue: [
          event({
            attempts: 1,
            status: "retrying"
          })
        ],
        idpDirectorySyncJobs: [
          job({
            enabled: true,
            status: "scheduled"
          })
        ],
        tenant: {
          id: "tenant_unit"
        }
      } as unknown as EnterpriseSnapshot,
      updatedAt: now
    };
    let firstWrite = true;

    await expect(
      runIdentityProviderDirectoryEventRetryWorkflow({
        actor,
        dependencies: {
          assertTenantScoped: (scopedActor, tenantId) => {
            expect(scopedActor).toBe(actor);
            expect(tenantId).toBe(actor.tenantId);
          },
          createAuditLogEntry: (
            auditActor,
            action,
            entityType,
            entityId,
            metadata
          ): AuditLogEntry => ({
            action,
            actorId: auditActor.id,
            actorName: auditActor.name,
            actorRoles: ["school_admin"],
            createdAt: now,
            entityId,
            entityType,
            id: `audit_${action}`,
            metadata,
            tenantId: auditActor.tenantId
          }),
          loadState: async () => state,
          nextRosterSyncRunAt: () => "2026-06-16T12:30:00.000Z",
          runIdentityProviderDirectorySync: async () => {
            throw new Error("Sync should not run when the live job is paused.");
          },
          sanitizeIdentityProviderDirectorySyncJob: (syncJob) => syncJob,
          updateState: async (mutator) => {
            if (firstWrite) {
              firstWrite = false;
              state = {
                ...state,
                snapshot: {
                  ...state.snapshot,
                  idpDirectorySyncJobs: state.snapshot.idpDirectorySyncJobs.map((syncJob) => ({
                    ...syncJob,
                    enabled: false,
                    status: "paused"
                  }))
                }
              };
            }

            state = mutator(state);
            return state;
          }
        },
        request: {
          eventId: "idp_event_unit"
        }
      })
    ).rejects.toThrow("IdP directory sync job is paused.");

    expect(state.snapshot.idpDirectoryEventQueue[0]).toMatchObject({
      attempts: 1,
      status: "retrying"
    });
    expect(state.auditLog).toHaveLength(0);
  });

  it("runs IdP sync jobs through live event queue validation", async () => {
    const actor = {
      id: "admin_unit",
      name: "Admin Unit",
      tenantId: "tenant_unit"
    };
    const sampleUsers = [
      {
        email: "teacher@school.example",
        status: "active" as const
      }
    ];
    let state: EnterpriseStateFile = {
      auditLog: [],
      schemaVersion: 1,
      snapshot: {
        idpDirectoryEventQueue: [],
        idpDirectorySyncJobs: [
          job({
            frequency: "manual",
            mode: "apply",
            sampleUsers
          })
        ],
        tenant: {
          id: "tenant_unit"
        }
      } as unknown as EnterpriseSnapshot,
      updatedAt: now
    };
    const completedRun = syncRun({
      appliedAt: "2026-06-15T12:30:00.000Z",
      trigger: "manual"
    });

    const result = await runIdentityProviderDirectorySyncJobWorkflow({
      actor,
      dependencies: {
        assertTenantScoped: (scopedActor, tenantId) => {
          expect(tenantId).toBe(scopedActor.tenantId);
        },
        createAuditLogEntry: (
          auditActor,
          action,
          entityType,
          entityId,
          metadata
        ): AuditLogEntry => ({
          action,
          actorId: auditActor.id,
          actorName: auditActor.name,
          actorRoles: ["school_admin"],
          createdAt: now,
          entityId,
          entityType,
          id: `audit_${action}`,
          metadata,
          tenantId: auditActor.tenantId
        }),
        loadState: async () => state,
        nextRosterSyncRunAt: () => "2026-06-16T12:30:00.000Z",
        runIdentityProviderDirectorySync: async (request, syncActor) => {
          expect(syncActor).toBe(actor);
          expect(request).toMatchObject({
            deprovisionMissingUsers: false,
            jobId: "idp_job_unit",
            mode: "apply",
            providerName: "Microsoft Entra",
            trigger: "manual",
            users: sampleUsers
          });
          return {
            snapshot: state.snapshot,
            syncRun: completedRun
          };
        },
        sanitizeIdentityProviderDirectorySyncJob: (syncJob) => ({
          ...syncJob,
          webhookSecret: undefined
        }),
        updateState: async (mutator) => {
          state = mutator(state);
          return state;
        }
      },
      request: {
        jobId: "idp_job_unit"
      }
    });

    expect(result.event).toMatchObject({
      status: "completed",
      trigger: "manual",
      userCount: 1
    });
    expect(result.job).toMatchObject({
      id: "idp_job_unit",
      lastRunAt: "2026-06-15T12:30:00.000Z",
      lastRunStatus: "completed"
    });
    expect(state.auditLog.map((entry) => entry.action)).toContain(
      "idp.directory_event.queued"
    );
  });

  it("rejects malformed IdP sync job run input before state access", async () => {
    const actor = {
      id: "admin_unit",
      name: "Admin Unit",
      tenantId: "tenant_unit"
    };
    const loadState = vi.fn(async () => {
      throw new Error("loadState should not run for invalid IdP sync job run input");
    });
    const updateState = vi.fn(async () => {
      throw new Error("updateState should not run for invalid IdP sync job run input");
    });

    await expect(
      runIdentityProviderDirectorySyncJobWorkflow({
        actor,
        dependencies: {
          assertTenantScoped: vi.fn(),
          createAuditLogEntry: vi.fn(),
          loadState,
          nextRosterSyncRunAt: vi.fn(),
          runIdentityProviderDirectorySync: vi.fn(),
          sanitizeIdentityProviderDirectorySyncJob: vi.fn(),
          updateState
        },
        request: {
          jobId: "idp/job/unit",
          trigger: "webhook"
        } as unknown as RunIdentityProviderDirectorySyncJobInput
      })
    ).rejects.toMatchObject({ status: 400 });

    expect(loadState).not.toHaveBeenCalled();
    expect(updateState).not.toHaveBeenCalled();
  });

  it("rejects malformed IdP sync job run queue input before state write", async () => {
    const actor = {
      id: "admin_unit",
      name: "Admin Unit",
      tenantId: "tenant_unit"
    };
    const assertTenantScoped = vi.fn();
    const createAuditLogEntry = vi.fn();
    const updateState = vi.fn(async () => {
      throw new Error("updateState should not run for invalid IdP sync job run queue input");
    });

    await expect(
      queueIdentityProviderDirectorySyncJobRunEvent({
        actor,
        dependencies: {
          assertTenantScoped,
          createAuditLogEntry,
          updateState
        },
        jobId: "idp/job/unit",
        trigger: "webhook" as never
      })
    ).rejects.toMatchObject({ status: 400 });

    expect(updateState).not.toHaveBeenCalled();
    expect(assertTenantScoped).not.toHaveBeenCalled();
    expect(createAuditLogEntry).not.toHaveBeenCalled();
  });

  it("rejects job runs when the live job is paused before event queue write", async () => {
    const actor = {
      id: "admin_unit",
      name: "Admin Unit",
      tenantId: "tenant_unit"
    };
    let state: EnterpriseStateFile = {
      auditLog: [],
      schemaVersion: 1,
      snapshot: {
        idpDirectoryEventQueue: [],
        idpDirectorySyncJobs: [
          job({
            enabled: true,
            sampleUsers: [
              {
                email: "teacher@school.example",
                status: "active"
              }
            ]
          })
        ],
        tenant: {
          id: "tenant_unit"
        }
      } as unknown as EnterpriseSnapshot,
      updatedAt: now
    };
    let firstWrite = true;

    await expect(
      runIdentityProviderDirectorySyncJobWorkflow({
        actor,
        dependencies: {
          assertTenantScoped: (scopedActor, tenantId) => {
            expect(tenantId).toBe(scopedActor.tenantId);
          },
          createAuditLogEntry: (
            auditActor,
            action,
            entityType,
            entityId,
            metadata
          ): AuditLogEntry => ({
            action,
            actorId: auditActor.id,
            actorName: auditActor.name,
            actorRoles: ["school_admin"],
            createdAt: now,
            entityId,
            entityType,
            id: `audit_${action}`,
            metadata,
            tenantId: auditActor.tenantId
          }),
          loadState: async () => state,
          nextRosterSyncRunAt: () => "2026-06-16T12:30:00.000Z",
          runIdentityProviderDirectorySync: async () => {
            throw new Error("Sync should not run when the live job is paused.");
          },
          sanitizeIdentityProviderDirectorySyncJob: (syncJob) => syncJob,
          updateState: async (mutator) => {
            if (firstWrite) {
              firstWrite = false;
              state = {
                ...state,
                snapshot: {
                  ...state.snapshot,
                  idpDirectorySyncJobs: state.snapshot.idpDirectorySyncJobs.map((syncJob) => ({
                    ...syncJob,
                    enabled: false,
                    status: "paused"
                  }))
                }
              };
            }

            state = mutator(state);
            return state;
          }
        },
        request: {
          jobId: "idp_job_unit"
        }
      })
    ).rejects.toThrow("IdP directory sync job is paused.");

    expect(state.snapshot.idpDirectoryEventQueue).toHaveLength(0);
    expect(state.auditLog).toHaveLength(0);
  });

  it("rejects malformed IdP event queue input before state write", async () => {
    const actor = {
      id: "admin_unit",
      name: "Admin Unit",
      tenantId: "tenant_unit"
    };
    const createAuditLogEntry = vi.fn();
    const updateState = vi.fn(async () => {
      throw new Error("updateState should not run for invalid IdP event queue input");
    });

    await expect(
      queueIdentityProviderDirectoryEvent({
        dependencies: {
          createAuditLogEntry,
          updateState
        },
        eventInput: {
          actor,
          deprovisionMissingUsers: false,
          job: job({
            id: "idp/job/unit"
          }),
          trigger: "manual",
          users: [
            {
              email: "teacher@school.example",
              status: "active"
            }
          ]
        }
      })
    ).rejects.toMatchObject({ status: 400 });

    expect(updateState).not.toHaveBeenCalled();
    expect(createAuditLogEntry).not.toHaveBeenCalled();
  });

  it("rejects malformed IdP webhook input before state access", async () => {
    const loadState = vi.fn(async () => {
      throw new Error("loadState should not run for invalid IdP webhook input");
    });
    const updateState = vi.fn(async () => {
      throw new Error("updateState should not run for invalid IdP webhook input");
    });

    await expect(
      runIdentityProviderDirectoryWebhookWorkflow({
        dependencies: {
          createAuditLogEntry: vi.fn(),
          loadState,
          nextRosterSyncRunAt: vi.fn(),
          runIdentityProviderDirectorySync: vi.fn(),
          sanitizeIdentityProviderDirectorySyncJob: vi.fn(),
          updateState
        },
        request: {
          jobId: "idp_job_unit",
          signature: "not-a-sha256-signature",
          timestamp: "not-a-date",
          users: []
        } as unknown as RunIdentityProviderDirectoryWebhookInput
      })
    ).rejects.toMatchObject({ status: 400 });

    expect(loadState).not.toHaveBeenCalled();
    expect(updateState).not.toHaveBeenCalled();
  });

  it("runs signed directory webhook workflow through queue and processing", async () => {
    const users = [
      {
        email: "teacher@school.example",
        status: "active" as const
      }
    ];
    const payload = identityProviderDirectoryWebhookPayload({
      users,
      deprovisionMissingUsers: true
    });
    const signature = createHmac("sha256", "webhook_secret_unit")
      .update(`${now}.${payload}`)
      .digest("hex");
    let state: EnterpriseStateFile = {
      auditLog: [],
      schemaVersion: 1,
      snapshot: {
        idpDirectoryEventQueue: [],
        idpDirectorySyncJobs: [
          job({
            deprovisionMissingUsers: true,
            frequency: "daily",
            mode: "apply",
            webhookEnabled: true,
            webhookSecret: "webhook_secret_unit",
            webhookSecretConfigured: true
          })
        ],
        tenant: {
          id: "tenant_unit"
        }
      } as unknown as EnterpriseSnapshot,
      updatedAt: now
    };
    const completedRun = syncRun({
      appliedAt: "2026-06-15T12:30:00.000Z"
    });

    const result = await runIdentityProviderDirectoryWebhookWorkflow({
      dependencies: {
        createAuditLogEntry: (
          auditActor,
          action,
          entityType,
          entityId,
          metadata
        ): AuditLogEntry => ({
          action,
          actorId: auditActor.id,
          actorName: auditActor.name,
          actorRoles: auditActor.roles,
          createdAt: now,
          entityId,
          entityType,
          id: `audit_${action}`,
          metadata,
          tenantId: auditActor.tenantId
        }),
        loadState: async () => state,
        nextRosterSyncRunAt: () => "2026-06-16T12:30:00.000Z",
        runIdentityProviderDirectorySync: async (request, syncActor) => {
          expect(syncActor).toMatchObject({
            id: "idp_webhook_idp_job_unit",
            roles: ["school_admin"]
          });
          expect(request).toMatchObject({
            deprovisionMissingUsers: true,
            jobId: "idp_job_unit",
            mode: "apply",
            trigger: "webhook",
            users
          });
          return {
            snapshot: state.snapshot,
            syncRun: completedRun
          };
        },
        sanitizeIdentityProviderDirectorySyncJob: (syncJob) => ({
          ...syncJob,
          webhookSecret: undefined
        }),
        updateState: async (mutator) => {
          state = mutator(state);
          return state;
        }
      },
      request: {
        jobId: "idp_job_unit",
        signature: `sha256=${signature}`,
        timestamp: now,
        users
      }
    });

    expect(result.event).toMatchObject({
      status: "completed",
      trigger: "webhook",
      userCount: 1
    });
    expect(result.job).toMatchObject({
      id: "idp_job_unit",
      lastRunAt: "2026-06-15T12:30:00.000Z",
      webhookSecret: undefined
    });
    expect(state.auditLog.map((entry) => entry.action)).toEqual(
      expect.arrayContaining([
        "idp.directory_event.queued",
        "idp.directory_sync.webhook_received"
      ])
    );
  });

  it("returns completed webhook replays without queueing or reprocessing the sync", async () => {
    const users = [
      {
        email: "teacher@school.example",
        status: "active" as const
      }
    ];
    const payload = identityProviderDirectoryWebhookPayload({
      users,
      deprovisionMissingUsers: true
    });
    const signature = createHmac("sha256", "webhook_secret_unit")
      .update(`${now}.${payload}`)
      .digest("hex");
    const replayKey = identityProviderDirectoryWebhookReplayKey({
      jobId: "idp_job_unit",
      payload,
      signature,
      timestamp: now
    });
    const completedRun = syncRun({
      appliedAt: "2026-06-15T12:30:00.000Z"
    });
    const runIdentityProviderDirectorySync = vi.fn();
    let state: EnterpriseStateFile = {
      auditLog: [],
      schemaVersion: 1,
      snapshot: {
        idpDirectoryEventQueue: [
          event({
            completedAt: "2026-06-15T12:30:00.000Z",
            id: "idp_event_completed_webhook",
            payloadHash: "payload_hash_completed_webhook",
            status: "completed",
            syncRunId: completedRun.id,
            webhookReplayKey: replayKey,
            webhookTimestamp: now
          })
        ],
        idpDirectorySyncJobs: [
          job({
            deprovisionMissingUsers: true,
            frequency: "daily",
            mode: "apply",
            sampleUsers: users,
            webhookEnabled: true,
            webhookSecret: "webhook_secret_unit",
            webhookSecretConfigured: true
          })
        ],
        idpDirectorySyncRuns: [completedRun],
        tenant: {
          id: "tenant_unit"
        }
      } as unknown as EnterpriseSnapshot,
      updatedAt: now
    };

    const result = await runIdentityProviderDirectoryWebhookWorkflow({
      dependencies: {
        createAuditLogEntry: (
          auditActor,
          action,
          entityType,
          entityId,
          metadata
        ): AuditLogEntry => ({
          action,
          actorId: auditActor.id,
          actorName: auditActor.name,
          actorRoles: auditActor.roles,
          createdAt: now,
          entityId,
          entityType,
          id: `audit_${action}`,
          metadata,
          tenantId: auditActor.tenantId
        }),
        loadState: async () => state,
        nextRosterSyncRunAt: () => "2026-06-16T12:30:00.000Z",
        runIdentityProviderDirectorySync,
        sanitizeIdentityProviderDirectorySyncJob: (syncJob) => ({
          ...syncJob,
          webhookSecret: undefined
        }),
        updateState: async (mutator) => {
          state = mutator(state);
          return state;
        }
      },
      request: {
        jobId: "idp_job_unit",
        signature: `sha256=${signature}`,
        timestamp: now,
        users
      }
    });

    expect(runIdentityProviderDirectorySync).not.toHaveBeenCalled();
    expect(result.event?.id).toBe("idp_event_completed_webhook");
    expect(result.syncRun.id).toBe(completedRun.id);
    expect(result.job.webhookSecret).toBeUndefined();
    expect(state.snapshot.idpDirectoryEventQueue).toHaveLength(1);
    expect(state.auditLog).toHaveLength(1);
    expect(state.auditLog[0]).toMatchObject({
      action: "idp.directory_event.replay_ignored",
      entityId: "idp_event_completed_webhook",
      metadata: {
        replayKey,
        syncRunId: completedRun.id
      }
    });
  });
});
