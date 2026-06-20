import { afterEach, describe, expect, it, vi } from "vitest";
import { enterpriseSnapshot } from "../../src/features/enterprise/mockEnterpriseData";
import type {
  AuditAction,
  AuditLogEntry,
  EnterpriseSnapshot,
  ImplementationChecklistItem,
  UpdateImplementationChecklistItemInput
} from "../../src/features/enterprise/types";
import { EnterpriseRepositoryError } from "./enterpriseErrors";
import type { EnterpriseStateFile } from "./enterpriseStateTypes";
import {
  applyImplementationChecklistItemUpdate,
  implementationChecklistBlockerNote,
  implementationChecklistItemUpdatedAuditMetadata,
  runImplementationChecklistItemUpdateWorkflow
} from "./enterpriseImplementationChecklistMutation";

const actor = {
  id: "user_impl",
  tenantId: "tenant_unit"
};

function checklistItem(
  overrides: Partial<ImplementationChecklistItem> = {}
): ImplementationChecklistItem {
  return {
    category: "tenant_setup",
    description: "Complete setup.",
    id: "check_unit",
    ownerRole: "school_admin",
    required: true,
    status: "in_progress",
    tenantId: "tenant_unit",
    title: "Setup step",
    ...overrides
  };
}

function snapshotFixture(overrides: Partial<EnterpriseSnapshot> = {}): EnterpriseSnapshot {
  return {
    ...enterpriseSnapshot,
    implementationChecklist: [checklistItem()],
    tenant: {
      ...enterpriseSnapshot.tenant,
      id: "tenant_unit"
    },
    ...overrides
  };
}

function stateFile(snapshot: EnterpriseSnapshot): EnterpriseStateFile {
  return {
    auditLog: [],
    schemaVersion: 1,
    snapshot,
    updatedAt: "2026-06-15T00:00:00.000Z"
  };
}

function auditEntry(input: {
  action: AuditAction;
  entityId?: string;
  entityType: AuditLogEntry["entityType"];
  metadata?: AuditLogEntry["metadata"];
}): AuditLogEntry {
  return {
    action: input.action,
    actorId: actor.id,
    actorName: "Implementation Admin",
    actorRoles: ["owner"],
    createdAt: "2026-06-15T00:00:00.000Z",
    entityId: input.entityId,
    entityType: input.entityType,
    id: "audit_checklist",
    metadata: input.metadata,
    tenantId: actor.tenantId
  };
}

function workflowDependencies(stateRef: { state: EnterpriseStateFile }) {
  return {
    assertTenantScoped: (
      scopedActor: typeof actor,
      tenantId?: string
    ) => {
      if (tenantId && tenantId !== scopedActor.tenantId) {
        throw new EnterpriseRepositoryError(403, "Actor cannot access this tenant.");
      }
    },
    createAuditLogEntry: (
      _actor: typeof actor,
      action: AuditAction,
      entityType: AuditLogEntry["entityType"],
      entityId?: string,
      metadata?: AuditLogEntry["metadata"]
    ) =>
      auditEntry({
        action,
        entityId,
        entityType,
        metadata
      }),
    loadState: async () => stateRef.state,
    now: () => "2026-06-15T12:00:00.000Z",
    updateState: async (mutator: (state: EnterpriseStateFile) => EnterpriseStateFile) => {
      stateRef.state = mutator(stateRef.state);
      return stateRef.state;
    }
  };
}

describe("enterprise implementation checklist mutation", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("applies completion timestamps and audit metadata", () => {
    const item = checklistItem();
    const updated = applyImplementationChecklistItemUpdate({
      existingItem: item,
      now: "2026-06-15T12:00:00.000Z",
      request: {
        id: item.id,
        status: "completed"
      }
    });

    expect(updated).toMatchObject({
      completedAt: "2026-06-15T12:00:00.000Z",
      status: "completed",
      updatedAt: "2026-06-15T12:00:00.000Z"
    });
    expect(implementationChecklistItemUpdatedAuditMetadata({
      item,
      request: {
        id: item.id,
        status: "completed"
      }
    })).toEqual({
      blockerNote: null,
      category: "tenant_setup",
      required: true,
      status: "completed"
    });
  });

  it("uses live checklist item metadata inside the write", async () => {
    const stateRef = {
      state: stateFile(snapshotFixture({
        implementationChecklist: [
          checklistItem({
            blockerNote: "Stale blocker",
            required: true
          })
        ]
      }))
    };
    const dependencies = {
      ...workflowDependencies(stateRef),
      updateState: async (mutator: (state: EnterpriseStateFile) => EnterpriseStateFile) => {
        stateRef.state = {
          ...stateRef.state,
          snapshot: {
            ...stateRef.state.snapshot,
            implementationChecklist: [
              checklistItem({
                blockerNote: "Live blocker",
                category: "lms",
                required: false
              })
            ]
          }
        };
        stateRef.state = mutator(stateRef.state);
        return stateRef.state;
      }
    };

    const snapshot = await runImplementationChecklistItemUpdateWorkflow({
      actor,
      dependencies,
      request: {
        id: "check_unit",
        status: "blocked"
      }
    });

    expect(implementationChecklistBlockerNote({
      existingItem: checklistItem({ blockerNote: "Live blocker" }),
      request: {
        id: "check_unit",
        status: "blocked"
      }
    })).toBe("Live blocker");
    expect(snapshot.implementationChecklist[0]).toMatchObject({
      blockerNote: "Live blocker",
      status: "blocked",
      updatedAt: "2026-06-15T12:00:00.000Z"
    });
    expect(stateRef.state.auditLog[0]).toMatchObject({
      action: "implementation.step.updated",
      entityId: "check_unit",
      entityType: "implementation_step",
      metadata: {
        blockerNote: "Live blocker",
        category: "lms",
        required: false,
        status: "blocked"
      }
    });
  });

  it("rejects updates when the live checklist item disappears before write", async () => {
    const stateRef = { state: stateFile(snapshotFixture()) };
    const dependencies = {
      ...workflowDependencies(stateRef),
      updateState: async (mutator: (state: EnterpriseStateFile) => EnterpriseStateFile) => {
        stateRef.state = {
          ...stateRef.state,
          snapshot: {
            ...stateRef.state.snapshot,
            implementationChecklist: []
          }
        };
        stateRef.state = mutator(stateRef.state);
        return stateRef.state;
      }
    };

    await expect(runImplementationChecklistItemUpdateWorkflow({
      actor,
      dependencies,
      request: {
        id: "check_unit",
        status: "completed"
      }
    })).rejects.toMatchObject({
      status: 404
    });
    expect(stateRef.state.auditLog).toEqual([]);
  });

  it("updates checklist items from the authoritative base snapshot when file state is stale", async () => {
    const stateRef = {
      state: stateFile(snapshotFixture({
        implementationChecklist: []
      }))
    };
    const baseSnapshot = snapshotFixture({
      implementationChecklist: [
        checklistItem({
          category: "lms",
          id: "check_postgres",
          status: "in_progress"
        })
      ]
    });

    const snapshot = await runImplementationChecklistItemUpdateWorkflow({
      actor,
      baseSnapshot,
      dependencies: workflowDependencies(stateRef),
      request: {
        id: "check_postgres",
        status: "completed"
      }
    });

    expect(snapshot.implementationChecklist).toEqual([
      expect.objectContaining({
        id: "check_postgres",
        status: "completed"
      })
    ]);
    expect(stateRef.state.snapshot.implementationChecklist).toEqual([
      expect.objectContaining({
        id: "check_postgres",
        status: "completed"
      })
    ]);
    expect(stateRef.state.auditLog[0]).toMatchObject({
      action: "implementation.step.updated",
      entityId: "check_postgres"
    });
  });

  it("persists production implementation checklist updates through PostgreSQL authority without file mutation", async () => {
    vi.stubEnv("APP_ENV", "production");
    vi.stubEnv("ENTERPRISE_STATE_BACKEND", "postgres");

    const baseSnapshot = snapshotFixture({
      implementationChecklist: [
        checklistItem({
          id: "check_postgres",
          status: "in_progress"
        })
      ]
    });
    const loadState = vi.fn(async (): Promise<EnterpriseStateFile> => {
      throw new Error("Production implementation checklist update must not load JSON state.");
    });
    const updateState = vi.fn(
      async (
        _mutator: (state: EnterpriseStateFile) => EnterpriseStateFile
      ): Promise<EnterpriseStateFile> => {
        throw new Error("Production implementation checklist update must not mutate JSON state.");
      }
    );
    const persistImplementationChecklistUpdateToPostgres = vi.fn(
      async ({
        auditLog,
        snapshot
      }: {
        auditLog: AuditLogEntry[];
        snapshot: EnterpriseSnapshot;
      }): Promise<EnterpriseSnapshot> => {
        expect(auditLog).toEqual([
          expect.objectContaining({
            action: "implementation.step.updated",
            entityId: "check_postgres",
            metadata: expect.objectContaining({
              status: "completed"
            })
          })
        ]);
        expect(snapshot.implementationChecklist).toEqual([
          expect.objectContaining({
            id: "check_postgres",
            status: "completed"
          })
        ]);
        return snapshot;
      }
    );

    const snapshot = await runImplementationChecklistItemUpdateWorkflow({
      actor,
      baseSnapshot,
      dependencies: {
        ...workflowDependencies({ state: stateFile(snapshotFixture()) }),
        loadState,
        persistImplementationChecklistUpdateToPostgres,
        updateState
      },
      request: {
        id: "check_postgres",
        status: "completed"
      }
    });

    expect(snapshot.implementationChecklist[0]).toMatchObject({
      id: "check_postgres",
      status: "completed"
    });
    expect(loadState).not.toHaveBeenCalled();
    expect(updateState).not.toHaveBeenCalled();
    expect(persistImplementationChecklistUpdateToPostgres).toHaveBeenCalledTimes(1);
  });

  it("requires PostgreSQL authority before production implementation checklist state access", async () => {
    vi.stubEnv("APP_ENV", "production");
    vi.stubEnv("ENTERPRISE_STATE_BACKEND", "postgres");

    const loadState = vi.fn(async (): Promise<EnterpriseStateFile> => {
      throw new Error("Production implementation checklist update must not load JSON state.");
    });
    const updateState = vi.fn(
      async (
        _mutator: (state: EnterpriseStateFile) => EnterpriseStateFile
      ): Promise<EnterpriseStateFile> => {
        throw new Error("Production implementation checklist update must not mutate JSON state.");
      }
    );

    await expect(runImplementationChecklistItemUpdateWorkflow({
      actor,
      dependencies: {
        ...workflowDependencies({ state: stateFile(snapshotFixture()) }),
        loadState,
        updateState
      },
      request: {
        id: "check_unit",
        status: "completed"
      }
    })).rejects.toMatchObject({
      message:
        "PostgreSQL-authoritative implementation checklist update requires a PostgreSQL-backed base snapshot and persistence dependency.",
      status: 503
    });

    expect(loadState).not.toHaveBeenCalled();
    expect(updateState).not.toHaveBeenCalled();
  });

  it("rejects malformed implementation checklist input before state access", async () => {
    const stateRef = { state: stateFile(snapshotFixture()) };
    const loadState = vi.fn(async (): Promise<EnterpriseStateFile> => {
      throw new Error("loadState should not run for invalid implementation checklist input");
    });
    const updateState = vi.fn(
      async (
        _mutator: (state: EnterpriseStateFile) => EnterpriseStateFile
      ): Promise<EnterpriseStateFile> => {
        throw new Error("updateState should not run for invalid implementation checklist input");
      }
    );

    await expect(runImplementationChecklistItemUpdateWorkflow({
      actor,
      dependencies: {
        ...workflowDependencies(stateRef),
        loadState,
        updateState
      },
      request: {
        id: "check_unit",
        status: "paused"
      } as unknown as UpdateImplementationChecklistItemInput
    })).rejects.toMatchObject({
      status: 400
    });

    expect(loadState).not.toHaveBeenCalled();
    expect(updateState).not.toHaveBeenCalled();
  });
});
