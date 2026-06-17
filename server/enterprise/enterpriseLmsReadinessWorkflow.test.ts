import { describe, expect, it, vi } from "vitest";
import { enterpriseSnapshot } from "../../src/features/enterprise/mockEnterpriseData";
import type {
  AuditAction,
  AuditLogEntry,
  EnterpriseProcurementReadinessPacket,
  EnterpriseSnapshot,
  EnterpriseTrustEvidencePacket,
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
