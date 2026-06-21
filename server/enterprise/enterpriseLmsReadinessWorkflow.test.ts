import { afterEach, describe, expect, it, vi } from "vitest";
import { enterpriseSnapshot } from "../../src/features/enterprise/mockEnterpriseData";
import type {
  AuditAction,
  AuditLogEntry,
  EnterpriseProcurementReadinessPacket,
  EnterpriseSnapshot,
  EnterpriseTrustEvidencePacket,
  HardenEnterpriseLmsReadinessInput,
  LmsIntegration
} from "../../src/features/enterprise/types";
import type { EnterpriseStateFile } from "./enterpriseStateTypes";
import {
  defaultLmsReadinessNote,
  runEnterpriseLmsReadinessHardeningWorkflow,
  runLmsReadinessWorkflow,
  type LmsReadinessActor
} from "./enterpriseLmsReadinessWorkflow";

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function stateFile(snapshot: EnterpriseSnapshot): EnterpriseStateFile {
  return {
    auditLog: [],
    schemaVersion: 1,
    snapshot,
    updatedAt: "2026-06-15T00:00:00.000Z"
  };
}

const actor: LmsReadinessActor = {
  id: enterpriseSnapshot.user.id,
  name: enterpriseSnapshot.user.name,
  roles: ["owner"],
  tenantId: enterpriseSnapshot.tenant.id
};

function expectActorTenantScoped(scopedActor: LmsReadinessActor, tenantId?: string): void {
  expect(tenantId).toBe(scopedActor.tenantId);
}

function snapshotWithTenant(snapshot: EnterpriseSnapshot, tenantId: string): EnterpriseSnapshot {
  return {
    ...clone(snapshot),
    tenant: {
      ...clone(snapshot.tenant),
      id: tenantId
    }
  };
}

function procurementPacket(label: string): EnterpriseProcurementReadinessPacket {
  return { label } as unknown as EnterpriseProcurementReadinessPacket;
}

function trustPacket(label: string): EnterpriseTrustEvidencePacket {
  return { label } as unknown as EnterpriseTrustEvidencePacket;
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
    actorName: actor.name,
    actorRoles: actor.roles,
    createdAt: "2026-06-15T00:00:00.000Z",
    entityId: input.entityId,
    entityType: input.entityType,
    id: "audit_lms_readiness",
    metadata: input.metadata,
    tenantId: actor.tenantId
  };
}

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("enterprise LMS readiness workflow", () => {
  it("builds the default hardening note", () => {
    expect(defaultLmsReadinessNote({ actorName: "Aylin Demir" })).toBe(
      "LMS readiness hardened by Aylin Demir; retryable sync issues and ready classroom assignments were reconciled."
    );
  });

  it("retries failed syncs, syncs ready assignments, and completes LMS checklist items", async () => {
    const integration = enterpriseSnapshot.integrations.find(
      (item) => item.status === "connected"
    ) as LmsIntegration;
    let state = stateFile({
      ...clone(enterpriseSnapshot),
      assignments: [
        {
          ...clone(enterpriseSnapshot.assignments[0]),
          deliveryStatus: "delivered",
          id: "assignment_ready",
          lmsSyncStatus: "not_synced",
          studentVisible: true
        }
      ],
      implementationChecklist: [
        {
          category: "lms",
          description: "Connect and validate LMS integration.",
          id: "check_lms",
          ownerRole: "school_admin",
          required: true,
          status: "in_progress",
          tenantId: enterpriseSnapshot.tenant.id,
          title: "Connect LMS"
        },
        {
          category: "tenant_setup",
          description: "Other setup work.",
          id: "check_other",
          ownerRole: "school_admin",
          required: true,
          status: "in_progress",
          tenantId: enterpriseSnapshot.tenant.id,
          title: "Other"
        }
      ],
      integrations: [integration],
      lmsSyncRuns: [
        {
          ...clone(enterpriseSnapshot.lmsSyncRuns[0]),
          attempt: 1,
          id: "run_retry",
          integrationId: integration.id,
          maxAttempts: 3,
          status: "failed"
        },
        {
          ...clone(enterpriseSnapshot.lmsSyncRuns[1]),
          id: "run_synced",
          integrationId: integration.id,
          status: "synced"
        }
      ]
    });
    const loadState = vi.fn(async () => state);
    const retryLmsSyncRun = vi.fn(async (input) => {
      state = {
        ...state,
        snapshot: {
          ...state.snapshot,
          lmsSyncRuns: state.snapshot.lmsSyncRuns.map((run) =>
            run.id === input.runId ? { ...run, status: "synced" } : run
          )
        }
      };

      return state.snapshot;
    });
    const syncAssignmentToLms = vi.fn(async (input) => {
      state = {
        ...state,
        snapshot: {
          ...state.snapshot,
          assignments: state.snapshot.assignments.map((assignment) =>
            assignment.id === input.assignmentId
              ? { ...assignment, lmsIntegrationId: input.integrationId, lmsSyncStatus: "synced" }
              : assignment
          )
        }
      };

      return state.snapshot;
    });
    const updateImplementationChecklistItem = vi.fn(async (input) => {
      state = {
        ...state,
        snapshot: {
          ...state.snapshot,
          implementationChecklist: state.snapshot.implementationChecklist.map((item) =>
            item.id === input.id ? { ...item, status: input.status } : item
          )
        }
      };

      return state.snapshot;
    });
    const result = await runLmsReadinessWorkflow({
      actor,
      dependencies: {
        assertTenantScoped: expectActorTenantScoped,
        loadState,
        retryLmsSyncRun,
        syncAssignmentToLms,
        updateImplementationChecklistItem
      },
      integration,
      request: {
        completeChecklist: true,
        retryFailedRuns: true,
        syncDeliveredAssignments: true
      }
    });

    expect(result).toMatchObject({
      completedChecklistItemIds: ["check_lms"],
      retriedRunIds: ["run_retry"],
      syncedAssignmentIds: ["assignment_ready"]
    });
    expect(retryLmsSyncRun).toHaveBeenCalledWith(
      {
        integrationId: integration.id,
        runId: "run_retry"
      },
      actor,
      expect.any(Object)
    );
    expect(syncAssignmentToLms).toHaveBeenCalledWith(
      {
        assignmentId: "assignment_ready",
        integrationId: integration.id
      },
      actor,
      expect.any(Object)
    );
    expect(updateImplementationChecklistItem).toHaveBeenCalledWith(
      {
        id: "check_lms",
        status: "completed"
      },
      actor,
      expect.any(Object)
    );
  });

  it("respects disabled hardening steps", async () => {
    const integration = enterpriseSnapshot.integrations.find(
      (item) => item.status === "connected"
    ) as LmsIntegration;
    const state = stateFile(clone(enterpriseSnapshot));
    const dependencies = {
      assertTenantScoped: vi.fn(expectActorTenantScoped),
      loadState: vi.fn(async () => state),
      retryLmsSyncRun: vi.fn(async () => state.snapshot),
      syncAssignmentToLms: vi.fn(async () => state.snapshot),
      updateImplementationChecklistItem: vi.fn(async () => state.snapshot)
    };
    const result = await runLmsReadinessWorkflow({
      actor,
      dependencies,
      integration,
      request: {
        completeChecklist: false,
        note: "Document disabled LMS hardening toggles without mutating workflow state.",
        retryFailedRuns: false,
        syncDeliveredAssignments: false
      }
    });

    expect(result).toMatchObject({
      completedChecklistItemIds: [],
      retriedRunIds: [],
      syncedAssignmentIds: []
    });
    expect(dependencies.retryLmsSyncRun).not.toHaveBeenCalled();
    expect(dependencies.syncAssignmentToLms).not.toHaveBeenCalled();
    expect(dependencies.updateImplementationChecklistItem).not.toHaveBeenCalled();
  });

  it("rejects malformed LMS readiness workflow input before state access", async () => {
    const integration = enterpriseSnapshot.integrations.find(
      (item) => item.status === "connected"
    ) as LmsIntegration;
    const dependencies = {
      assertTenantScoped: vi.fn(),
      loadState: vi.fn(async () => stateFile(clone(enterpriseSnapshot))),
      retryLmsSyncRun: vi.fn(async () => clone(enterpriseSnapshot)),
      syncAssignmentToLms: vi.fn(async () => clone(enterpriseSnapshot)),
      updateImplementationChecklistItem: vi.fn(async () => clone(enterpriseSnapshot))
    };

    await expect(
      runLmsReadinessWorkflow({
        actor,
        dependencies,
        integration,
        request: {
          completeChecklist: "yes",
          integrationId: "../integration_unit",
          note: "Unsafe\u0000note",
          tenantId: "tenant_escape"
        } as unknown as HardenEnterpriseLmsReadinessInput
      })
    ).rejects.toMatchObject({
      message: expect.stringContaining("Enterprise LMS readiness hardening input is invalid"),
      status: 400
    });

    expect(dependencies.loadState).not.toHaveBeenCalled();
    expect(dependencies.assertTenantScoped).not.toHaveBeenCalled();
    expect(dependencies.retryLmsSyncRun).not.toHaveBeenCalled();
    expect(dependencies.syncAssignmentToLms).not.toHaveBeenCalled();
    expect(dependencies.updateImplementationChecklistItem).not.toHaveBeenCalled();
  });

  it("rejects cross-tenant LMS readiness base snapshots before child mutations", async () => {
    const integration = enterpriseSnapshot.integrations.find(
      (item) => item.status === "connected"
    ) as LmsIntegration;
    const crossTenantSnapshot = snapshotWithTenant(enterpriseSnapshot, "tenant_escape");
    const dependencies = {
      assertTenantScoped: vi.fn((_scopedActor: LmsReadinessActor, tenantId?: string) => {
        if (tenantId === "tenant_escape") {
          throw new Error("cross-tenant LMS readiness baseline rejected");
        }
      }),
      loadState: vi.fn(async () => stateFile(crossTenantSnapshot)),
      retryLmsSyncRun: vi.fn(async () => clone(enterpriseSnapshot)),
      syncAssignmentToLms: vi.fn(async () => clone(enterpriseSnapshot)),
      updateImplementationChecklistItem: vi.fn(async () => clone(enterpriseSnapshot))
    };

    await expect(
      runLmsReadinessWorkflow({
        actor,
        dependencies,
        integration,
        request: {
          completeChecklist: true,
          retryFailedRuns: true,
          syncDeliveredAssignments: true
        }
      })
    ).rejects.toThrow("cross-tenant LMS readiness baseline rejected");

    expect(dependencies.retryLmsSyncRun).not.toHaveBeenCalled();
    expect(dependencies.syncAssignmentToLms).not.toHaveBeenCalled();
    expect(dependencies.updateImplementationChecklistItem).not.toHaveBeenCalled();
  });

  it("rejects cross-tenant LMS retry snapshots before assignment sync", async () => {
    const integration = enterpriseSnapshot.integrations.find(
      (item) => item.status === "connected"
    ) as LmsIntegration;
    const baseSnapshot: EnterpriseSnapshot = {
      ...clone(enterpriseSnapshot),
      assignments: [
        {
          ...clone(enterpriseSnapshot.assignments[0]),
          deliveryStatus: "delivered",
          id: "assignment_after_retry",
          lmsSyncStatus: "not_synced",
          studentVisible: true
        }
      ],
      integrations: [integration],
      lmsSyncRuns: [
        {
          ...clone(enterpriseSnapshot.lmsSyncRuns[0]),
          attempt: 1,
          id: "run_retry_cross_tenant",
          integrationId: integration.id,
          maxAttempts: 3,
          status: "failed"
        }
      ]
    };
    const crossTenantSnapshot = snapshotWithTenant(baseSnapshot, "tenant_escape");
    const dependencies = {
      assertTenantScoped: vi.fn((_scopedActor: LmsReadinessActor, tenantId?: string) => {
        if (tenantId === "tenant_escape") {
          throw new Error("cross-tenant LMS retry snapshot rejected");
        }
      }),
      loadState: vi.fn(async () => stateFile(baseSnapshot)),
      retryLmsSyncRun: vi.fn(async () => crossTenantSnapshot),
      syncAssignmentToLms: vi.fn(async () => baseSnapshot),
      updateImplementationChecklistItem: vi.fn(async () => baseSnapshot)
    };

    await expect(
      runLmsReadinessWorkflow({
        actor,
        dependencies,
        integration,
        request: {
          completeChecklist: true,
          retryFailedRuns: true,
          syncDeliveredAssignments: true
        }
      })
    ).rejects.toThrow("cross-tenant LMS retry snapshot rejected");

    expect(dependencies.retryLmsSyncRun).toHaveBeenCalledTimes(1);
    expect(dependencies.syncAssignmentToLms).not.toHaveBeenCalled();
    expect(dependencies.updateImplementationChecklistItem).not.toHaveBeenCalled();
  });

  it("rejects cross-tenant LMS assignment sync snapshots before checklist completion", async () => {
    const integration = enterpriseSnapshot.integrations.find(
      (item) => item.status === "connected"
    ) as LmsIntegration;
    const baseSnapshot: EnterpriseSnapshot = {
      ...clone(enterpriseSnapshot),
      assignments: [
        {
          ...clone(enterpriseSnapshot.assignments[0]),
          deliveryStatus: "delivered",
          id: "assignment_sync_cross_tenant",
          lmsSyncStatus: "not_synced",
          studentVisible: true
        }
      ],
      implementationChecklist: [
        {
          category: "lms",
          description: "Connect and validate LMS integration.",
          id: "check_lms_after_sync",
          ownerRole: "school_admin",
          required: true,
          status: "in_progress",
          tenantId: enterpriseSnapshot.tenant.id,
          title: "Connect LMS"
        }
      ],
      integrations: [integration],
      lmsSyncRuns: []
    };
    const crossTenantSnapshot = snapshotWithTenant(baseSnapshot, "tenant_escape");
    const dependencies = {
      assertTenantScoped: vi.fn((_scopedActor: LmsReadinessActor, tenantId?: string) => {
        if (tenantId === "tenant_escape") {
          throw new Error("cross-tenant LMS sync snapshot rejected");
        }
      }),
      loadState: vi.fn(async () => stateFile(baseSnapshot)),
      retryLmsSyncRun: vi.fn(async () => baseSnapshot),
      syncAssignmentToLms: vi.fn(async () => crossTenantSnapshot),
      updateImplementationChecklistItem: vi.fn(async () => baseSnapshot)
    };

    await expect(
      runLmsReadinessWorkflow({
        actor,
        dependencies,
        integration,
        request: {
          completeChecklist: true,
          retryFailedRuns: true,
          syncDeliveredAssignments: true
        }
      })
    ).rejects.toThrow("cross-tenant LMS sync snapshot rejected");

    expect(dependencies.syncAssignmentToLms).toHaveBeenCalledTimes(1);
    expect(dependencies.updateImplementationChecklistItem).not.toHaveBeenCalled();
  });

  it("rejects cross-tenant LMS checklist snapshots before workflow completion", async () => {
    const integration = enterpriseSnapshot.integrations.find(
      (item) => item.status === "connected"
    ) as LmsIntegration;
    const baseSnapshot: EnterpriseSnapshot = {
      ...clone(enterpriseSnapshot),
      assignments: [],
      implementationChecklist: [
        {
          category: "lms",
          description: "Connect and validate LMS integration.",
          id: "check_lms_cross_tenant",
          ownerRole: "school_admin",
          required: true,
          status: "in_progress",
          tenantId: enterpriseSnapshot.tenant.id,
          title: "Connect LMS"
        }
      ],
      integrations: [integration],
      lmsSyncRuns: []
    };
    const crossTenantSnapshot = snapshotWithTenant(baseSnapshot, "tenant_escape");
    const dependencies = {
      assertTenantScoped: vi.fn((_scopedActor: LmsReadinessActor, tenantId?: string) => {
        if (tenantId === "tenant_escape") {
          throw new Error("cross-tenant LMS checklist snapshot rejected");
        }
      }),
      loadState: vi.fn(async () => stateFile(baseSnapshot)),
      retryLmsSyncRun: vi.fn(async () => baseSnapshot),
      syncAssignmentToLms: vi.fn(async () => baseSnapshot),
      updateImplementationChecklistItem: vi.fn(async () => crossTenantSnapshot)
    };

    await expect(
      runLmsReadinessWorkflow({
        actor,
        dependencies,
        integration,
        request: {
          completeChecklist: true,
          retryFailedRuns: true,
          syncDeliveredAssignments: true
        }
      })
    ).rejects.toThrow("cross-tenant LMS checklist snapshot rejected");

    expect(dependencies.updateImplementationChecklistItem).toHaveBeenCalledTimes(1);
  });

  it("rejects malformed enterprise LMS readiness input before state or evidence work", async () => {
    const loadState = vi.fn(async () => stateFile(clone(enterpriseSnapshot)));
    const updateState = vi.fn(
      async (
        mutator: (state: EnterpriseStateFile) => EnterpriseStateFile
      ): Promise<EnterpriseStateFile> => mutator(await loadState())
    );
    const assertTenantScoped = vi.fn();
    const retryLmsSyncRun = vi.fn(async () => clone(enterpriseSnapshot));
    const syncAssignmentToLms = vi.fn(async () => clone(enterpriseSnapshot));
    const updateImplementationChecklistItem = vi.fn(async () => clone(enterpriseSnapshot));
    const createAuditLogEntry = vi.fn(() =>
      auditEntry({
        action: "lms.readiness_hardened",
        entityType: "enterprise"
      })
    );
    const buildEnterpriseProcurementReadinessPacket = vi.fn(() => procurementPacket("invalid"));
    const buildEnterpriseTrustEvidencePacket = vi.fn(() => trustPacket("invalid"));

    await expect(
      runEnterpriseLmsReadinessHardeningWorkflow({
        actor,
        dependencies: {
          assertTenantScoped,
          buildEnterpriseProcurementReadinessPacket,
          buildEnterpriseTrustEvidencePacket,
          createAuditLogEntry,
          loadState,
          retryLmsSyncRun,
          syncAssignmentToLms,
          updateImplementationChecklistItem,
          updateState
        },
        request: {
          retryFailedRuns: "later",
          syncDeliveredAssignments: true,
          tenantId: "tenant_escape"
        } as unknown as HardenEnterpriseLmsReadinessInput
      })
    ).rejects.toMatchObject({
      message: expect.stringContaining("Enterprise LMS readiness hardening input is invalid"),
      status: 400
    });

    expect(loadState).not.toHaveBeenCalled();
    expect(updateState).not.toHaveBeenCalled();
    expect(assertTenantScoped).not.toHaveBeenCalled();
    expect(retryLmsSyncRun).not.toHaveBeenCalled();
    expect(syncAssignmentToLms).not.toHaveBeenCalled();
    expect(updateImplementationChecklistItem).not.toHaveBeenCalled();
    expect(createAuditLogEntry).not.toHaveBeenCalled();
    expect(buildEnterpriseProcurementReadinessPacket).not.toHaveBeenCalled();
    expect(buildEnterpriseTrustEvidencePacket).not.toHaveBeenCalled();
  });

  it("rejects cross-tenant enterprise LMS final state before evidence packets", async () => {
    const integration = enterpriseSnapshot.integrations.find(
      (item) => item.status === "connected"
    ) as LmsIntegration;
    const baseSnapshot: EnterpriseSnapshot = {
      ...clone(enterpriseSnapshot),
      assignments: [],
      implementationChecklist: [],
      integrations: [integration],
      lmsSyncRuns: []
    };
    const crossTenantSnapshot = snapshotWithTenant(baseSnapshot, "tenant_escape");
    const loadState = vi.fn(async () => stateFile(baseSnapshot));
    const updateState = vi.fn(
      async (
        mutator: (state: EnterpriseStateFile) => EnterpriseStateFile
      ): Promise<EnterpriseStateFile> => ({
        ...mutator(await loadState()),
        snapshot: crossTenantSnapshot
      })
    );
    const assertTenantScoped = vi.fn((_scopedActor: LmsReadinessActor, tenantId?: string) => {
      if (tenantId === "tenant_escape") {
        throw new Error("cross-tenant enterprise LMS final state rejected");
      }
    });
    const createAuditLogEntry = vi.fn(() =>
      auditEntry({
        action: "lms.readiness_hardened",
        entityType: "enterprise"
      })
    );
    const buildEnterpriseProcurementReadinessPacket = vi.fn(() => procurementPacket("final"));
    const buildEnterpriseTrustEvidencePacket = vi.fn(() => trustPacket("final"));

    await expect(
      runEnterpriseLmsReadinessHardeningWorkflow({
        actor,
        baseSnapshot,
        dependencies: {
          assertTenantScoped,
          buildEnterpriseProcurementReadinessPacket,
          buildEnterpriseTrustEvidencePacket,
          createAuditLogEntry,
          loadState,
          retryLmsSyncRun: vi.fn(async () => baseSnapshot),
          syncAssignmentToLms: vi.fn(async () => baseSnapshot),
          updateImplementationChecklistItem: vi.fn(async () => baseSnapshot),
          updateState
        },
        request: {
          completeChecklist: false,
          note: "Document disabled LMS hardening toggles before final-state tenant enforcement.",
          retryFailedRuns: false,
          syncDeliveredAssignments: false
        }
      })
    ).rejects.toThrow("cross-tenant enterprise LMS final state rejected");

    expect(updateState).toHaveBeenCalledTimes(1);
    expect(buildEnterpriseProcurementReadinessPacket).not.toHaveBeenCalled();
    expect(buildEnterpriseTrustEvidencePacket).not.toHaveBeenCalled();
  });

  it("runs enterprise LMS readiness hardening with audit and readiness packets", async () => {
    const integration = enterpriseSnapshot.integrations.find(
      (item) => item.status === "connected"
    ) as LmsIntegration;
    let state = stateFile({
      ...clone(enterpriseSnapshot),
      integrations: [integration],
      lmsSyncRuns: [],
      assignments: [],
      implementationChecklist: []
    });
    const retryLmsSyncRun = vi.fn(async () => state.snapshot);
    const syncAssignmentToLms = vi.fn(async () => state.snapshot);
    const updateImplementationChecklistItem = vi.fn(async () => state.snapshot);

    const result = await runEnterpriseLmsReadinessHardeningWorkflow({
      actor,
      dependencies: {
        assertTenantScoped: (scopedActor, tenantId) => {
          expect(tenantId).toBe(scopedActor.tenantId);
        },
        buildEnterpriseProcurementReadinessPacket: () => procurementPacket("lms"),
        buildEnterpriseTrustEvidencePacket: () => trustPacket("lms"),
        createAuditLogEntry: (_actor, action, entityType, entityId, metadata) =>
          auditEntry({
            action,
            entityId,
            entityType,
            metadata
          }),
        loadState: vi.fn(async () => state),
        retryLmsSyncRun,
        syncAssignmentToLms,
        updateImplementationChecklistItem,
        updateState: async (mutator) => {
          state = mutator(state);
          return state;
        }
      },
      request: {
        completeChecklist: false,
        note: "  Harden LMS now.  ",
        retryFailedRuns: false,
        syncDeliveredAssignments: false
      }
    });

    expect(result).toMatchObject({
      completedChecklistItemIds: [],
      integrationId: integration.id,
      retriedRunIds: [],
      syncedAssignmentIds: []
    });
    expect(result.procurementReadiness).toEqual(procurementPacket("lms"));
    expect(result.trustEvidence).toEqual(trustPacket("lms"));
    expect(state.auditLog[0]).toMatchObject({
      action: "lms.readiness_hardened",
      entityId: enterpriseSnapshot.tenant.id,
      entityType: "enterprise",
      metadata: {
        completedChecklistItems: 0,
        integrationId: integration.id,
        note: "Harden LMS now.",
        retriedRuns: 0,
        syncedAssignments: 0
      }
    });
    expect(retryLmsSyncRun).not.toHaveBeenCalled();
    expect(syncAssignmentToLms).not.toHaveBeenCalled();
    expect(updateImplementationChecklistItem).not.toHaveBeenCalled();
  });

  it("persists production enterprise LMS readiness through PostgreSQL authority without file mutation", async () => {
    vi.stubEnv("APP_ENV", "production");
    vi.stubEnv("ENTERPRISE_STATE_BACKEND", "postgres");

    const integration = enterpriseSnapshot.integrations.find(
      (item) => item.status === "connected"
    ) as LmsIntegration;
    let workflowSnapshot: EnterpriseSnapshot = {
      ...clone(enterpriseSnapshot),
      assignments: [
        {
          ...clone(enterpriseSnapshot.assignments[0]),
          deliveryStatus: "delivered",
          id: "assignment_lms_prod_ready",
          lmsSyncStatus: "not_synced",
          studentVisible: true
        }
      ],
      implementationChecklist: [
        {
          category: "lms",
          description: "Connect and validate LMS integration.",
          id: "check_lms_prod",
          ownerRole: "school_admin",
          required: true,
          status: "in_progress",
          tenantId: enterpriseSnapshot.tenant.id,
          title: "Connect LMS"
        }
      ],
      integrations: [integration],
      lmsSyncRuns: [
        {
          ...clone(enterpriseSnapshot.lmsSyncRuns[0]),
          attempt: 1,
          id: "run_lms_prod_retry",
          integrationId: integration.id,
          maxAttempts: 3,
          status: "failed"
        }
      ]
    };
    const baseAuditLog: EnterpriseStateFile["auditLog"] = [
      auditEntry({
        action: "tenant.launch.signed_off",
        entityId: workflowSnapshot.tenant.id,
        entityType: "enterprise"
      })
    ];
    const loadState = vi.fn(async () => {
      throw new Error("Production LMS readiness must not load JSON state.");
    });
    const updateState = vi.fn(async () => {
      throw new Error("Production LMS readiness must not mutate JSON state.");
    });
    const retryLmsSyncRun = vi.fn(async (_input, _actor, baseSnapshot) => {
      expect(baseSnapshot).toBe(workflowSnapshot);
      workflowSnapshot = {
        ...workflowSnapshot,
        lmsSyncRuns: workflowSnapshot.lmsSyncRuns.map((run) =>
          run.id === "run_lms_prod_retry" ? { ...run, status: "synced" } : run
        )
      };
      return workflowSnapshot;
    });
    const syncAssignmentToLms = vi.fn(async (_input, _actor, baseSnapshot) => {
      expect(baseSnapshot).toBe(workflowSnapshot);
      workflowSnapshot = {
        ...workflowSnapshot,
        assignments: workflowSnapshot.assignments.map((assignment) =>
          assignment.id === "assignment_lms_prod_ready"
            ? { ...assignment, lmsIntegrationId: integration.id, lmsSyncStatus: "synced" }
            : assignment
        )
      };
      return workflowSnapshot;
    });
    const updateImplementationChecklistItem = vi.fn(async (_input, _actor, baseSnapshot) => {
      expect(baseSnapshot).toBe(workflowSnapshot);
      workflowSnapshot = {
        ...workflowSnapshot,
        implementationChecklist: workflowSnapshot.implementationChecklist.map((item) =>
          item.id === "check_lms_prod" ? { ...item, status: "completed" } : item
        )
      };
      return workflowSnapshot;
    });
    const persistLmsReadinessMutationToPostgres = vi.fn(async ({ auditLog, snapshot }) => {
      expect(auditLog).toEqual([
        expect.objectContaining({
          action: "lms.readiness_hardened",
          entityId: workflowSnapshot.tenant.id,
          tenantId: actor.tenantId
        })
      ]);
      expect(snapshot).toBe(workflowSnapshot);
      return workflowSnapshot;
    });
    const buildEnterpriseProcurementReadinessPacket = vi.fn((snapshot, auditLog) => {
      expect(snapshot).toBe(workflowSnapshot);
      expect(auditLog).toEqual([
        expect.objectContaining({ action: "lms.readiness_hardened" }),
        ...baseAuditLog
      ]);
      return procurementPacket("lms-prod");
    });
    const buildEnterpriseTrustEvidencePacket = vi.fn((snapshot, auditLog) => {
      expect(snapshot).toBe(workflowSnapshot);
      expect(auditLog[0]).toMatchObject({ action: "lms.readiness_hardened" });
      return trustPacket("lms-prod");
    });

    const result = await runEnterpriseLmsReadinessHardeningWorkflow({
      actor,
      baseAuditLog,
      baseSnapshot: workflowSnapshot,
      dependencies: {
        assertTenantScoped: expectActorTenantScoped,
        buildEnterpriseProcurementReadinessPacket,
        buildEnterpriseTrustEvidencePacket,
        createAuditLogEntry: (_actor, action, entityType, entityId, metadata) =>
          auditEntry({
            action,
            entityId,
            entityType,
            metadata
          }),
        loadState,
        persistLmsReadinessMutationToPostgres,
        retryLmsSyncRun,
        syncAssignmentToLms,
        updateImplementationChecklistItem,
        updateState
      },
      request: {
        completeChecklist: true,
        note: "Production LMS readiness",
        retryFailedRuns: true,
        syncDeliveredAssignments: true
      }
    });

    expect(result).toMatchObject({
      completedChecklistItemIds: ["check_lms_prod"],
      integrationId: integration.id,
      retriedRunIds: ["run_lms_prod_retry"],
      syncedAssignmentIds: ["assignment_lms_prod_ready"]
    });
    expect(loadState).not.toHaveBeenCalled();
    expect(updateState).not.toHaveBeenCalled();
    expect(persistLmsReadinessMutationToPostgres).toHaveBeenCalledTimes(1);
    expect(buildEnterpriseProcurementReadinessPacket).toHaveBeenCalledTimes(1);
    expect(buildEnterpriseTrustEvidencePacket).toHaveBeenCalledTimes(1);
  });

  it("requires PostgreSQL authority before production LMS readiness state access", async () => {
    vi.stubEnv("APP_ENV", "production");
    vi.stubEnv("ENTERPRISE_STATE_BACKEND", "postgres");

    const loadState = vi.fn(async () => {
      throw new Error("Production LMS readiness must not load JSON state.");
    });
    const updateState = vi.fn(async () => {
      throw new Error("Production LMS readiness must not mutate JSON state.");
    });
    const childMutation = vi.fn(async () => clone(enterpriseSnapshot));
    const buildEnterpriseProcurementReadinessPacket = vi.fn(() => procurementPacket("blocked"));
    const buildEnterpriseTrustEvidencePacket = vi.fn(() => trustPacket("blocked"));

    await expect(
      runEnterpriseLmsReadinessHardeningWorkflow({
        actor,
        dependencies: {
          assertTenantScoped: vi.fn(),
          buildEnterpriseProcurementReadinessPacket,
          buildEnterpriseTrustEvidencePacket,
          createAuditLogEntry: vi.fn(),
          loadState,
          retryLmsSyncRun: childMutation,
          syncAssignmentToLms: childMutation,
          updateImplementationChecklistItem: childMutation,
          updateState
        },
        request: {
          completeChecklist: true,
          retryFailedRuns: true,
          syncDeliveredAssignments: true
        }
      })
    ).rejects.toMatchObject({
      message: "PostgreSQL-authoritative LMS readiness hardening requires a PostgreSQL-backed base snapshot and persistence dependency.",
      status: 503
    });

    expect(loadState).not.toHaveBeenCalled();
    expect(updateState).not.toHaveBeenCalled();
    expect(childMutation).not.toHaveBeenCalled();
    expect(buildEnterpriseProcurementReadinessPacket).not.toHaveBeenCalled();
    expect(buildEnterpriseTrustEvidencePacket).not.toHaveBeenCalled();
  });

  it("carries the authoritative base snapshot through LMS readiness steps", async () => {
    const integration = enterpriseSnapshot.integrations.find(
      (item) => item.status === "connected"
    ) as LmsIntegration;
    const staleState = stateFile({
      ...clone(enterpriseSnapshot),
      assignments: [],
      implementationChecklist: [],
      integrations: [integration],
      lmsSyncRuns: []
    });
    let workflowSnapshot: EnterpriseSnapshot = {
      ...clone(enterpriseSnapshot),
      assignments: [
        {
          ...clone(enterpriseSnapshot.assignments[0]),
          deliveryStatus: "delivered",
          id: "assignment_postgres_ready",
          lmsSyncStatus: "not_synced",
          studentVisible: true
        }
      ],
      implementationChecklist: [
        {
          category: "lms",
          description: "Connect and validate LMS integration.",
          id: "check_lms_postgres",
          ownerRole: "school_admin",
          required: true,
          status: "in_progress",
          tenantId: enterpriseSnapshot.tenant.id,
          title: "Connect LMS"
        }
      ],
      integrations: [integration],
      lmsSyncRuns: [
        {
          ...clone(enterpriseSnapshot.lmsSyncRuns[0]),
          attempt: 1,
          id: "run_postgres_retry",
          integrationId: integration.id,
          maxAttempts: 3,
          status: "failed"
        }
      ]
    };
    const seenBaseSnapshots: EnterpriseSnapshot[] = [];
    const result = await runLmsReadinessWorkflow({
      actor,
      baseSnapshot: workflowSnapshot,
      dependencies: {
        assertTenantScoped: expectActorTenantScoped,
        loadState: vi.fn(async () => staleState),
        retryLmsSyncRun: vi.fn(async (_input, _actor, baseSnapshot) => {
          seenBaseSnapshots.push(baseSnapshot as EnterpriseSnapshot);
          workflowSnapshot = {
            ...workflowSnapshot,
            lmsSyncRuns: workflowSnapshot.lmsSyncRuns.map((run) =>
              run.id === "run_postgres_retry" ? { ...run, status: "synced" } : run
            )
          };
          return workflowSnapshot;
        }),
        syncAssignmentToLms: vi.fn(async (_input, _actor, baseSnapshot) => {
          seenBaseSnapshots.push(baseSnapshot as EnterpriseSnapshot);
          workflowSnapshot = {
            ...workflowSnapshot,
            assignments: workflowSnapshot.assignments.map((assignment) =>
              assignment.id === "assignment_postgres_ready"
                ? { ...assignment, lmsIntegrationId: integration.id, lmsSyncStatus: "synced" }
                : assignment
            )
          };
          return workflowSnapshot;
        }),
        updateImplementationChecklistItem: vi.fn(async (_input, _actor, baseSnapshot) => {
          seenBaseSnapshots.push(baseSnapshot as EnterpriseSnapshot);
          workflowSnapshot = {
            ...workflowSnapshot,
            implementationChecklist: workflowSnapshot.implementationChecklist.map((item) =>
              item.id === "check_lms_postgres" ? { ...item, status: "completed" } : item
            )
          };
          return workflowSnapshot;
        })
      },
      integration,
      request: {
        completeChecklist: true,
        retryFailedRuns: true,
        syncDeliveredAssignments: true
      }
    });

    expect(result).toMatchObject({
      completedChecklistItemIds: ["check_lms_postgres"],
      retriedRunIds: ["run_postgres_retry"],
      syncedAssignmentIds: ["assignment_postgres_ready"]
    });
    expect(result.snapshot.assignments[0]).toMatchObject({
      id: "assignment_postgres_ready",
      lmsSyncStatus: "synced"
    });
    expect(result.snapshot.implementationChecklist[0]).toMatchObject({
      id: "check_lms_postgres",
      status: "completed"
    });
    expect(seenBaseSnapshots.map((snapshot) => ({
      assignments: snapshot.assignments.map((assignment) => assignment.id),
      checklist: snapshot.implementationChecklist.map((item) => item.id),
      runs: snapshot.lmsSyncRuns.map((run) => run.id)
    }))).toEqual([
      {
        assignments: ["assignment_postgres_ready"],
        checklist: ["check_lms_postgres"],
        runs: ["run_postgres_retry"]
      },
      {
        assignments: ["assignment_postgres_ready"],
        checklist: ["check_lms_postgres"],
        runs: ["run_postgres_retry"]
      },
      {
        assignments: ["assignment_postgres_ready"],
        checklist: ["check_lms_postgres"],
        runs: ["run_postgres_retry"]
      }
    ]);
  });
});
