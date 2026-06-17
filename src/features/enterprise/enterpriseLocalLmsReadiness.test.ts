import { describe, expect, it, vi } from "vitest";
import { enterpriseSnapshot } from "./mockEnterpriseData";
import {
  buildLocalLmsReadinessAuditMetadata,
  defaultLocalLmsReadinessNote,
  requireLocalConnectedLmsIntegration,
  runLocalLmsReadinessHardening,
  selectLocalAssignmentsReadyForLmsSync,
  selectLocalIncompleteLmsChecklistItems,
  selectLocalRetryableLmsSyncRuns
} from "./enterpriseLocalLmsReadiness";
import type {
  EnterpriseProcurementReadinessPacket,
  EnterpriseSnapshot,
  EnterpriseTrustEvidencePacket,
  ImplementationChecklistItem,
  LmsIntegration,
  LmsSyncQueueSummary,
  LmsSyncRun
} from "./types";

function cloneEnterpriseSnapshot(): EnterpriseSnapshot {
  return JSON.parse(JSON.stringify(enterpriseSnapshot)) as EnterpriseSnapshot;
}

describe("enterprise local LMS readiness", () => {
  it("builds the default hardening note from the local actor", () => {
    expect(defaultLocalLmsReadinessNote(enterpriseSnapshot)).toBe(
      `LMS readiness hardened by ${enterpriseSnapshot.user.name}; retryable sync issues and ready classroom assignments were reconciled.`
    );
  });

  it("requires a connected LMS integration", () => {
    const connectedIntegration = enterpriseSnapshot.integrations.find(
      (integration) => integration.status === "connected"
    ) as LmsIntegration;
    const disconnectedIntegration = {
      ...connectedIntegration,
      id: "integration_disconnected",
      status: "not_connected"
    } satisfies LmsIntegration;
    const snapshot = {
      ...cloneEnterpriseSnapshot(),
      integrations: [disconnectedIntegration, connectedIntegration]
    };

    expect(requireLocalConnectedLmsIntegration(snapshot)).toEqual(connectedIntegration);
    expect(
      requireLocalConnectedLmsIntegration(snapshot, {
        integrationId: connectedIntegration.id
      })
    ).toEqual(connectedIntegration);
    expect(() =>
      requireLocalConnectedLmsIntegration(snapshot, {
        integrationId: disconnectedIntegration.id
      })
    ).toThrow("LMS integration must be connected before LMS readiness can be hardened.");
    expect(() =>
      requireLocalConnectedLmsIntegration(snapshot, {
        integrationId: "missing_integration"
      })
    ).toThrow("Requested LMS integration was not found.");
    expect(() => requireLocalConnectedLmsIntegration({ ...snapshot, integrations: [] })).toThrow(
      "A connected LMS integration is required before LMS readiness can be hardened."
    );
  });

  it("selects retryable sync runs, ready assignments, and incomplete LMS checklist items", () => {
    const connectedIntegration = enterpriseSnapshot.integrations.find(
      (integration) => integration.status === "connected"
    ) as LmsIntegration;
    const retryableRuns = selectLocalRetryableLmsSyncRuns([
      {
        ...enterpriseSnapshot.lmsSyncRuns[0],
        attempt: 1,
        id: "run_failed",
        integrationId: connectedIntegration.id,
        maxAttempts: 3,
        status: "failed"
      },
      {
        ...enterpriseSnapshot.lmsSyncRuns[0],
        attempt: 3,
        id: "run_exhausted",
        integrationId: connectedIntegration.id,
        maxAttempts: 3,
        status: "failed"
      },
      {
        ...enterpriseSnapshot.lmsSyncRuns[0],
        id: "run_synced",
        integrationId: connectedIntegration.id,
        status: "synced"
      }
    ] satisfies LmsSyncRun[]);
    const assignments = [
      {
        ...enterpriseSnapshot.assignments[0],
        deliveryStatus: "delivered",
        id: "assignment_delivered",
        lmsSyncStatus: "not_synced",
        studentVisible: true
      },
      {
        ...enterpriseSnapshot.assignments[0],
        deliveryStatus: "closed",
        id: "assignment_closed",
        lmsSyncStatus: "not_synced",
        studentVisible: true
      },
      {
        ...enterpriseSnapshot.assignments[0],
        deliveryStatus: "delivered",
        id: "assignment_synced",
        lmsSyncStatus: "synced",
        studentVisible: true
      }
    ] satisfies EnterpriseSnapshot["assignments"];
    const implementationChecklist = [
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
    ] satisfies EnterpriseSnapshot["implementationChecklist"];
    const snapshot = {
      ...cloneEnterpriseSnapshot(),
      assignments,
      implementationChecklist
    };

    expect(retryableRuns.map((run) => run.id)).toEqual(["run_failed"]);
    expect(selectLocalAssignmentsReadyForLmsSync(snapshot).map((assignment) => assignment.id)).toEqual([
      "assignment_delivered"
    ]);
    expect(selectLocalIncompleteLmsChecklistItems(snapshot).map((item) => item.id)).toEqual([
      "check_lms"
    ]);
  });

  it("builds stable audit metadata for LMS readiness hardening", () => {
    const integration = enterpriseSnapshot.integrations.find(
      (item) => item.status === "connected"
    ) as LmsIntegration;

    expect(
      buildLocalLmsReadinessAuditMetadata({
        completedChecklistItemIds: ["check_lms"],
        integration,
        note: "Harden LMS now.",
        retriedRunIds: ["run_failed"],
        syncedAssignmentIds: ["assignment_ready", "assignment_delivered"]
      })
    ).toEqual({
      completedChecklistItems: 1,
      integrationId: integration.id,
      integrationName: integration.name,
      note: "Harden LMS now.",
      retriedRuns: 1,
      syncedAssignments: 2
    });
  });

  it("runs local LMS readiness hardening in retry, sync, checklist, and audit order", async () => {
    const integration = enterpriseSnapshot.integrations.find(
      (item) => item.status === "connected"
    ) as LmsIntegration;
    const retryableRun = {
      ...enterpriseSnapshot.lmsSyncRuns[0],
      attempt: 1,
      id: "lms_run_failed",
      integrationId: integration.id,
      maxAttempts: 3,
      status: "failed"
    } satisfies LmsSyncRun;
    const assignment = {
      ...enterpriseSnapshot.assignments[0],
      deliveryStatus: "delivered",
      id: "assignment_ready_for_lms",
      lmsSyncStatus: "not_synced",
      studentVisible: true
    } satisfies EnterpriseSnapshot["assignments"][number];
    const checklistItem = {
      category: "lms",
      description: "Connect and validate LMS integration.",
      id: "check_lms_ready",
      ownerRole: "school_admin",
      required: true,
      status: "in_progress",
      tenantId: enterpriseSnapshot.tenant.id,
      title: "Validate LMS"
    } satisfies ImplementationChecklistItem;
    let currentSnapshot: EnterpriseSnapshot = {
      ...cloneEnterpriseSnapshot(),
      assignments: [assignment],
      implementationChecklist: [checklistItem],
      integrations: [integration],
      lmsSyncRuns: [retryableRun]
    };
    const procurementReadiness = {
      requiredActions: []
    } as unknown as EnterpriseProcurementReadinessPacket;
    const trustEvidence = {
      controls: []
    } as unknown as EnterpriseTrustEvidencePacket;
    const lmsSyncQueue = {
      failed: 0,
      generatedAt: "2026-06-17T00:00:00.000Z",
      queued: 0,
      retryable: 0,
      retrying: 0,
      runs: [],
      synced: 1,
      tenantId: enterpriseSnapshot.tenant.id
    } satisfies LmsSyncQueueSummary;
    const retryLmsSyncRun = vi.fn(async () => {
      currentSnapshot = {
        ...currentSnapshot,
        lmsSyncRuns: [
          {
            ...retryableRun,
            status: "synced"
          }
        ]
      };
      return currentSnapshot;
    });
    const syncAssignmentToLms = vi.fn(async () => {
      currentSnapshot = {
        ...currentSnapshot,
        assignments: [
          {
            ...assignment,
            lmsSyncStatus: "synced"
          }
        ]
      };
      return currentSnapshot;
    });
    const updateImplementationChecklistItem = vi.fn(async () => {
      currentSnapshot = {
        ...currentSnapshot,
        implementationChecklist: [
          {
            ...checklistItem,
            status: "completed"
          }
        ]
      };
      return currentSnapshot;
    });
    const recordReadinessAudit = vi.fn();

    const result = await runLocalLmsReadinessHardening({
      buildLmsSyncQueue: () => lmsSyncQueue,
      buildProcurementReadiness: () => procurementReadiness,
      buildTrustEvidence: () => trustEvidence,
      getSnapshot: () => currentSnapshot,
      input: {
        note: " LMS readiness complete. "
      },
      recordReadinessAudit,
      retryLmsSyncRun,
      syncAssignmentToLms,
      updateImplementationChecklistItem
    });

    expect(retryLmsSyncRun).toHaveBeenCalledWith({
      integrationId: integration.id,
      runId: "lms_run_failed"
    });
    expect(syncAssignmentToLms).toHaveBeenCalledWith({
      assignmentId: "assignment_ready_for_lms",
      integrationId: integration.id
    });
    expect(updateImplementationChecklistItem).toHaveBeenCalledWith({
      id: "check_lms_ready",
      status: "completed"
    });
    expect(recordReadinessAudit).toHaveBeenCalledWith({
      snapshot: currentSnapshot,
      metadata: {
        completedChecklistItems: 1,
        integrationId: integration.id,
        integrationName: integration.name,
        note: "LMS readiness complete.",
        retriedRuns: 1,
        syncedAssignments: 1
      }
    });
    expect(result).toMatchObject({
      completedChecklistItemIds: ["check_lms_ready"],
      integrationId: integration.id,
      retriedRunIds: ["lms_run_failed"],
      syncedAssignmentIds: ["assignment_ready_for_lms"]
    });
    expect(result.lmsSyncQueue).toBe(lmsSyncQueue);
    expect(result.procurementReadiness).toBe(procurementReadiness);
    expect(result.trustEvidence).toBe(trustEvidence);
  });

  it("honors LMS readiness hardening skip flags while still recording audit evidence", async () => {
    const integration = enterpriseSnapshot.integrations.find(
      (item) => item.status === "connected"
    ) as LmsIntegration;
    const currentSnapshot = {
      ...cloneEnterpriseSnapshot(),
      integrations: [integration]
    } satisfies EnterpriseSnapshot;
    const recordReadinessAudit = vi.fn();

    const result = await runLocalLmsReadinessHardening({
      buildLmsSyncQueue: (snapshot) => ({
        failed: 0,
        generatedAt: "2026-06-17T00:00:00.000Z",
        queued: 0,
        retryable: 0,
        retrying: 0,
        runs: snapshot.lmsSyncRuns,
        synced: 0,
        tenantId: snapshot.tenant.id
      }),
      buildProcurementReadiness: () => ({ requiredActions: [] }) as unknown as EnterpriseProcurementReadinessPacket,
      buildTrustEvidence: () => ({ controls: [] }) as unknown as EnterpriseTrustEvidencePacket,
      getSnapshot: () => currentSnapshot,
      input: {
        completeChecklist: false,
        retryFailedRuns: false,
        syncDeliveredAssignments: false
      },
      recordReadinessAudit,
      retryLmsSyncRun: vi.fn(),
      syncAssignmentToLms: vi.fn(),
      updateImplementationChecklistItem: vi.fn()
    });

    expect(result).toMatchObject({
      completedChecklistItemIds: [],
      retriedRunIds: [],
      syncedAssignmentIds: []
    });
    expect(recordReadinessAudit).toHaveBeenCalledWith({
      snapshot: currentSnapshot,
      metadata: {
        completedChecklistItems: 0,
        integrationId: integration.id,
        integrationName: integration.name,
        note: defaultLocalLmsReadinessNote(currentSnapshot),
        retriedRuns: 0,
        syncedAssignments: 0
      }
    });
  });
});
