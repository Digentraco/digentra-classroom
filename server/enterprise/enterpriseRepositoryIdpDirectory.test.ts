import { afterEach, describe, expect, it, vi } from "vitest";
import { enterpriseSnapshot } from "../../src/features/enterprise/mockEnterpriseData";
import type {
  AuditLogEntry,
  EnterpriseRole,
  EnterpriseSnapshot,
  IdentityProviderDirectorySyncRun
} from "../../src/features/enterprise/types";
import type { EnterpriseStateFile } from "./enterpriseStateTypes";

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function idpSnapshot(): EnterpriseSnapshot {
  const snapshot = clone(enterpriseSnapshot);

  return {
    ...snapshot,
    idpDirectoryEventQueue: [
      {
        adapter: "generic_scim",
        attempts: 0,
        createdAt: "2026-06-20T00:00:00.000Z",
        deprovisionMissingUsers: false,
        id: "idp_event_repo",
        jobId: "idp_job_repo",
        maxAttempts: 3,
        mode: "dry_run",
        payloadHash: "payload_repo",
        providerName: "Okta",
        status: "retrying",
        tenantId: snapshot.tenant.id,
        trigger: "scheduled",
        updatedAt: "2026-06-20T00:00:00.000Z",
        userCount: 1,
        users: [
          {
            email: "teacher@northview.edu",
            status: "active"
          }
        ]
      }
    ],
    idpDirectorySyncJobs: [
      {
        adapter: "generic_scim",
        deprovisionMissingUsers: false,
        enabled: true,
        frequency: "daily",
        id: "idp_job_repo",
        mode: "dry_run",
        providerName: "Okta",
        sampleUsers: [
          {
            email: "teacher@northview.edu",
            status: "active"
          }
        ],
        status: "scheduled",
        tenantId: snapshot.tenant.id,
        updatedAt: "2026-06-20T00:00:00.000Z",
        webhookEnabled: true,
        webhookSecret: "super-secret-webhook-value",
        webhookSecretConfigured: true
      }
    ],
    idpDirectorySyncRuns: []
  };
}

function auditEntry(action: AuditLogEntry["action"], entityId: string): AuditLogEntry {
  return {
    action,
    actorId: "user_idp_repo",
    actorName: "IdP Admin",
    actorRoles: ["owner"],
    createdAt: "2026-06-20T00:00:00.000Z",
    entityId,
    entityType: "idp_directory_sync_job",
    id: `audit_repo_${action}_${entityId}`,
    tenantId: enterpriseSnapshot.tenant.id
  };
}

function syncRun(id: string): IdentityProviderDirectorySyncRun {
  return {
    createdAt: "2026-06-20T00:00:00.000Z",
    id,
    issues: [],
    mode: "dry_run",
    providerName: "Okta",
    requestedById: "user_idp_repo",
    requestedByName: "IdP Admin",
    status: "completed",
    summary: {
      errors: 0,
      sessionsToRevoke: 0,
      skipped: 0,
      staffToCreate: 0,
      staffToDeprovision: 0,
      staffToUpdate: 0,
      usersSeen: 1,
      warnings: 0
    },
    tenantId: enterpriseSnapshot.tenant.id,
    trigger: "manual"
  };
}

describe("enterprise repository IdP directory PostgreSQL authority", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
    vi.restoreAllMocks();
  });

  it("routes production IdP directory mutations through PostgreSQL-backed state adapters without JSON or mirror fallback", async () => {
    vi.stubEnv("APP_ENV", "production");
    vi.stubEnv("ENTERPRISE_STATE_BACKEND", "postgres");

    const snapshot = idpSnapshot();
    const mirrorEnterpriseOperationalStateToPostgres = vi.fn(
      async (_snapshot: EnterpriseSnapshot, _auditLog: AuditLogEntry[]) => undefined
    );
    const maybeMirrorEnterpriseOperationalSnapshotToPostgres = vi.fn(async () => {
      throw new Error("Production IdP directory mutations must not use snapshot mirror fallback.");
    });
    const maybeMirrorEnterpriseOperationalResultToPostgres = vi.fn(async () => {
      throw new Error("Production IdP directory mutations must not use result mirror fallback.");
    });
    const loadState = vi.fn(async () => {
      throw new Error("Production IdP directory mutation must not load JSON state.");
    });
    const updateState = vi.fn(async () => {
      throw new Error("Production IdP directory mutation must not update JSON state.");
    });
    const adapterReplaceSnapshotCalls: EnterpriseSnapshot[] = [];
    const enterpriseStateFileFromPostgresSnapshot = vi.fn(
      ({ snapshot: stateSnapshot }: { snapshot: EnterpriseSnapshot }): EnterpriseStateFile => ({
        auditLog: [],
        schemaVersion: 1,
        snapshot: stateSnapshot,
        updatedAt: "2026-06-20T00:00:00.000Z"
      })
    );
    const createPostgresAuthoritativeStateAdapter = vi.fn(
      ({ persist, state }: {
        persist: (input: {
          auditLog: AuditLogEntry[];
          snapshot: EnterpriseSnapshot;
        }) => Promise<unknown>;
        state: EnterpriseStateFile;
      }) => {
        let currentState = state;
        const persistedAuditLog: AuditLogEntry[] = [];

        return {
          getAuditLog: () => persistedAuditLog,
          getSnapshot: () => currentState.snapshot,
          loadState: vi.fn(async () => currentState),
          replaceSnapshot: vi.fn((nextSnapshot: EnterpriseSnapshot) => {
            adapterReplaceSnapshotCalls.push(nextSnapshot);
            currentState = {
              ...currentState,
              snapshot: nextSnapshot
            };
          }),
          updateState: vi.fn(
            async (mutator: (stateToUpdate: EnterpriseStateFile) => EnterpriseStateFile) => {
              const previousAuditIds = new Set(currentState.auditLog.map((entry) => entry.id));
              currentState = mutator(currentState);
              const auditLog = currentState.auditLog.filter(
                (entry) => !previousAuditIds.has(entry.id)
              );
              persistedAuditLog.splice(0, persistedAuditLog.length, ...auditLog);
              await persist({
                auditLog,
                snapshot: currentState.snapshot
              });

              return currentState;
            }
          )
        };
      }
    );

    vi.doMock("./enterpriseRepositoryKernel", async (importOriginal) => {
      const original =
        await importOriginal<typeof import("./enterpriseRepositoryKernel")>();

      return {
        ...original,
        assertStaffSeatCapacity: vi.fn(),
        assertTenantScoped: (actor: { tenantId: string }, tenantId?: string) => {
          if (tenantId && actor.tenantId !== tenantId) {
            throw new Error("Tenant mismatch");
          }
        },
        createAuditLogEntry: (
          _actor: unknown,
          action: AuditLogEntry["action"],
          _entityType: AuditLogEntry["entityType"],
          entityId?: string
        ) => auditEntry(action, entityId ?? "entity_repo"),
        loadState,
        updateState
      };
    });
    vi.doMock("./enterprisePostgresOperationalRecords", async (importOriginal) => {
      const original =
        await importOriginal<typeof import("./enterprisePostgresOperationalRecords")>();

      return {
        ...original,
        maybeMirrorEnterpriseOperationalResultToPostgres,
        maybeMirrorEnterpriseOperationalSnapshotToPostgres,
        mirrorEnterpriseOperationalStateToPostgres
      };
    });
    vi.doMock("./enterprisePostgresAuthoritativeState", () => ({
      createPostgresAuthoritativeStateAdapter,
      enterpriseStateFileFromPostgresSnapshot
    }));
    vi.doMock("./enterpriseIdpDirectoryEvents", async (importOriginal) => {
      const original =
        await importOriginal<typeof import("./enterpriseIdpDirectoryEvents")>();

      return {
        ...original,
        runIdentityProviderDirectorySyncJobUpsertWorkflow: vi.fn(
          async ({ baseSnapshot, dependencies }) => {
            const state = await dependencies.loadState();
            expect(state.snapshot).toBe(baseSnapshot);

            const updated = await dependencies.updateState((stateToUpdate: EnterpriseStateFile) => ({
              ...stateToUpdate,
              auditLog: [
                auditEntry("idp.directory_sync.scheduled", "idp_job_repo"),
                ...stateToUpdate.auditLog
              ],
              snapshot: {
                ...stateToUpdate.snapshot,
                idpDirectorySyncJobs: stateToUpdate.snapshot.idpDirectorySyncJobs
              }
            }));

            return updated.snapshot;
          }
        )
      };
    });
    vi.doMock("./enterpriseIdpDirectorySyncPreparation", () => ({
      runIdentityProviderDirectorySyncWorkflow: vi.fn(
        async ({ baseSnapshot, dependencies }) =>
          ({
            snapshot: await dependencies.persistIdentityProviderDirectorySyncToPostgres({
              auditLog: [auditEntry("idp.directory_sync.run", "idp_sync_repo")],
              snapshot: {
                ...baseSnapshot,
                idpDirectorySyncRuns: [
                  syncRun("idp_sync_repo"),
                  ...baseSnapshot.idpDirectorySyncRuns
                ]
              }
            }),
            syncRun: syncRun("idp_sync_repo")
          })
      )
    }));
    vi.doMock("./enterpriseIdpDirectoryEventProcessing", () => ({
      runIdentityProviderDirectoryEventRetryWorkflow: vi.fn(
        async ({ dependencies }) => {
          await dependencies.loadState();
          const syncResult = await dependencies.runIdentityProviderDirectorySync(
            {
              mode: "dry_run",
              providerName: "Okta",
              users: [{ email: "teacher@northview.edu", status: "active" }]
            },
            {
              id: "user_idp_repo",
              name: "IdP Admin",
              tenantId: snapshot.tenant.id
            }
          );
          const updated = await dependencies.updateState((stateToUpdate: EnterpriseStateFile) => ({
            ...stateToUpdate,
            auditLog: [
              auditEntry("idp.directory_event.retried", "idp_event_repo"),
              ...stateToUpdate.auditLog
            ],
            snapshot: syncResult.snapshot
          }));

          return {
            snapshot: updated.snapshot,
            syncRun: syncResult.syncRun,
            job: updated.snapshot.idpDirectorySyncJobs[0],
            event: updated.snapshot.idpDirectoryEventQueue[0]
          };
        }
      ),
      runIdentityProviderDirectorySyncJobWorkflow: vi.fn(
        async ({ dependencies }) => {
          await dependencies.loadState();
          const syncResult = await dependencies.runIdentityProviderDirectorySync(
            {
              mode: "dry_run",
              providerName: "Okta",
              users: [{ email: "teacher@northview.edu", status: "active" }]
            },
            {
              id: "user_idp_repo",
              name: "IdP Admin",
              tenantId: snapshot.tenant.id
            }
          );
          const updated = await dependencies.updateState((stateToUpdate: EnterpriseStateFile) => ({
            ...stateToUpdate,
            auditLog: [
              auditEntry("idp.directory_event.queued", "idp_event_repo"),
              ...stateToUpdate.auditLog
            ],
            snapshot: syncResult.snapshot
          }));

          return {
            snapshot: updated.snapshot,
            syncRun: syncResult.syncRun,
            job: updated.snapshot.idpDirectorySyncJobs[0],
            event: updated.snapshot.idpDirectoryEventQueue[0]
          };
        }
      ),
      runIdentityProviderDirectoryWebhookWorkflow: vi.fn(
        async ({ dependencies }) => {
          await dependencies.loadState();
          const syncResult = await dependencies.runIdentityProviderDirectorySync(
            {
              mode: "dry_run",
              providerName: "Okta",
              users: [{ email: "teacher@northview.edu", status: "active" }]
            },
            {
              id: "idp_webhook_idp_job_repo",
              name: "Okta webhook",
              roles: ["school_admin"],
              tenantId: snapshot.tenant.id
            }
          );
          const updated = await dependencies.updateState((stateToUpdate: EnterpriseStateFile) => ({
            ...stateToUpdate,
            auditLog: [
              auditEntry("idp.directory_sync.webhook_received", "idp_job_repo"),
              ...stateToUpdate.auditLog
            ],
            snapshot: syncResult.snapshot
          }));

          return {
            snapshot: updated.snapshot,
            syncRun: syncResult.syncRun,
            job: updated.snapshot.idpDirectorySyncJobs[0],
            event: updated.snapshot.idpDirectoryEventQueue[0]
          };
        }
      )
    }));

    const repository = await import("./enterpriseRepositoryIdpDirectory");
    const actor = {
      id: "user_idp_repo",
      name: "IdP Admin",
      roles: ["owner"] as EnterpriseRole[],
      tenantId: snapshot.tenant.id
    };

    await repository.upsertIdentityProviderDirectorySyncJob(
      {
        enabled: true,
        frequency: "daily",
        mode: "dry_run",
        providerName: "Okta",
        sampleUsers: [{ email: "teacher@northview.edu", status: "active" }]
      },
      actor,
      snapshot
    );
    await repository.runIdentityProviderDirectorySyncJob(
      { jobId: "idp_job_repo", trigger: "manual" },
      actor,
      snapshot
    );
    await repository.retryIdentityProviderDirectoryEvent(
      { eventId: "idp_event_repo" },
      actor,
      snapshot
    );
    await repository.runIdentityProviderDirectoryWebhook(
      {
        jobId: "idp_job_repo",
        signature: "signature",
        timestamp: "2026-06-20T00:00:00.000Z",
        users: [{ email: "teacher@northview.edu", status: "active" }]
      },
      snapshot
    );

    expect(mirrorEnterpriseOperationalStateToPostgres).toHaveBeenCalled();
    expect(createPostgresAuthoritativeStateAdapter).toHaveBeenCalledTimes(4);
    expect(enterpriseStateFileFromPostgresSnapshot).toHaveBeenCalledTimes(4);
    expect(adapterReplaceSnapshotCalls).toHaveLength(3);
    expect(adapterReplaceSnapshotCalls.every(
      (stateSnapshot) => stateSnapshot.idpDirectorySyncRuns[0]?.id === "idp_sync_repo"
    )).toBe(true);
    expect(
      mirrorEnterpriseOperationalStateToPostgres.mock.calls.map(
        ([, auditLog]) => auditLog.map((entry) => entry.action)
      )
    ).toEqual(
      expect.arrayContaining([
        ["idp.directory_sync.scheduled"],
        ["idp.directory_sync.run"],
        ["idp.directory_event.queued"],
        ["idp.directory_event.retried"],
        ["idp.directory_sync.webhook_received"]
      ])
    );
    expect(loadState).not.toHaveBeenCalled();
    expect(updateState).not.toHaveBeenCalled();
    expect(maybeMirrorEnterpriseOperationalSnapshotToPostgres).not.toHaveBeenCalled();
    expect(maybeMirrorEnterpriseOperationalResultToPostgres).not.toHaveBeenCalled();
  });

  it("fails closed before JSON access when production IdP directory mutations lack a PostgreSQL base snapshot", async () => {
    vi.stubEnv("APP_ENV", "production");
    vi.stubEnv("ENTERPRISE_STATE_BACKEND", "postgres");

    const loadState = vi.fn(async () => {
      throw new Error("Production IdP directory mutation must not load JSON state.");
    });
    const updateState = vi.fn(async () => {
      throw new Error("Production IdP directory mutation must not update JSON state.");
    });

    vi.doMock("./enterpriseRepositoryKernel", async (importOriginal) => {
      const original =
        await importOriginal<typeof import("./enterpriseRepositoryKernel")>();

      return {
        ...original,
        loadState,
        updateState
      };
    });

    const repository = await import("./enterpriseRepositoryIdpDirectory");
    const actor = {
      id: "user_idp_repo",
      name: "IdP Admin",
      roles: ["owner"] as EnterpriseRole[],
      tenantId: enterpriseSnapshot.tenant.id
    };

    await expect(repository.upsertIdentityProviderDirectorySyncJob(
      {
        enabled: true,
        frequency: "daily",
        mode: "dry_run",
        providerName: "Okta",
        sampleUsers: [{ email: "teacher@northview.edu", status: "active" }]
      },
      actor
    )).rejects.toMatchObject({
      message:
        "PostgreSQL-authoritative IdP directory sync job upsert requires a PostgreSQL-backed base snapshot.",
      status: 503
    });
    await expect(repository.runIdentityProviderDirectorySyncJob(
      { jobId: "idp_job_repo", trigger: "manual" },
      actor
    )).rejects.toMatchObject({
      message:
        "PostgreSQL-authoritative IdP directory sync job run requires a PostgreSQL-backed base snapshot.",
      status: 503
    });
    await expect(repository.retryIdentityProviderDirectoryEvent(
      { eventId: "idp_event_repo" },
      actor
    )).rejects.toMatchObject({
      message:
        "PostgreSQL-authoritative IdP directory event retry requires a PostgreSQL-backed base snapshot.",
      status: 503
    });
    await expect(repository.runIdentityProviderDirectoryWebhook({
      jobId: "idp_job_repo",
      signature: "signature",
      timestamp: "2026-06-20T00:00:00.000Z",
      users: [{ email: "teacher@northview.edu", status: "active" }]
    })).rejects.toMatchObject({
      message:
        "PostgreSQL-authoritative IdP directory webhook processing requires a PostgreSQL-backed base snapshot.",
      status: 503
    });

    expect(loadState).not.toHaveBeenCalled();
    expect(updateState).not.toHaveBeenCalled();
  });
});
