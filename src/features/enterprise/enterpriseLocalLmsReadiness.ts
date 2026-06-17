import { EnterpriseApiError } from "./enterpriseApiErrors";
import { buildLocalAssignmentReadiness } from "./enterpriseLocalAssignmentReadiness";
import type {
  Assignment,
  EnterpriseProcurementReadinessPacket,
  EnterpriseSnapshot,
  EnterpriseTrustEvidencePacket,
  HardenEnterpriseLmsReadinessInput,
  HardenEnterpriseLmsReadinessResult,
  ImplementationChecklistItem,
  LmsIntegration,
  LmsSyncQueueSummary,
  LmsSyncRun,
  RetryLmsSyncRunInput,
  SyncAssignmentToLmsInput,
  UpdateImplementationChecklistItemInput
} from "./types";

export interface RunLocalLmsReadinessHardeningInput {
  buildLmsSyncQueue: (snapshot: EnterpriseSnapshot) => LmsSyncQueueSummary;
  buildProcurementReadiness: () => EnterpriseProcurementReadinessPacket;
  buildTrustEvidence: () => EnterpriseTrustEvidencePacket;
  getSnapshot: () => EnterpriseSnapshot;
  input?: HardenEnterpriseLmsReadinessInput;
  recordReadinessAudit: (input: {
    metadata: Record<string, number | string>;
    snapshot: EnterpriseSnapshot;
  }) => void;
  retryLmsSyncRun: (input: RetryLmsSyncRunInput) => Promise<EnterpriseSnapshot>;
  syncAssignmentToLms: (input: SyncAssignmentToLmsInput) => Promise<EnterpriseSnapshot>;
  updateImplementationChecklistItem: (
    input: UpdateImplementationChecklistItemInput
  ) => Promise<EnterpriseSnapshot>;
}

export function defaultLocalLmsReadinessNote(snapshot: EnterpriseSnapshot): string {
  return `LMS readiness hardened by ${snapshot.user.name}; retryable sync issues and ready classroom assignments were reconciled.`;
}

export function requireLocalConnectedLmsIntegration(
  snapshot: EnterpriseSnapshot,
  input: Pick<HardenEnterpriseLmsReadinessInput, "integrationId"> = {}
): LmsIntegration {
  const integration = input.integrationId
    ? snapshot.integrations.find((item) => item.id === input.integrationId)
    : snapshot.integrations.find((item) => item.status === "connected");

  if (!integration) {
    throw new EnterpriseApiError(
      input.integrationId
        ? "Requested LMS integration was not found."
        : "A connected LMS integration is required before LMS readiness can be hardened."
    );
  }

  if (integration.status !== "connected") {
    throw new EnterpriseApiError(
      "LMS integration must be connected before LMS readiness can be hardened."
    );
  }

  return integration;
}

export function selectLocalRetryableLmsSyncRuns(runs: LmsSyncRun[]): LmsSyncRun[] {
  return runs.filter(
    (run) => ["failed", "retrying"].includes(run.status) && run.attempt < run.maxAttempts
  );
}

export function selectLocalAssignmentsReadyForLmsSync(snapshot: EnterpriseSnapshot): Assignment[] {
  return snapshot.assignments.filter((assignment) => {
    if (assignment.deliveryStatus === "closed" || assignment.lmsSyncStatus === "synced") {
      return false;
    }

    const readiness = buildLocalAssignmentReadiness(snapshot, assignment);

    return (
      assignment.studentVisible ||
      assignment.deliveryStatus === "delivered" ||
      readiness.status === "ready" ||
      readiness.status === "delivered"
    );
  });
}

export function selectLocalIncompleteLmsChecklistItems(
  snapshot: EnterpriseSnapshot
): ImplementationChecklistItem[] {
  return snapshot.implementationChecklist.filter(
    (item) => item.category === "lms" && item.status !== "completed"
  );
}

export function buildLocalLmsReadinessAuditMetadata(input: {
  completedChecklistItemIds: string[];
  integration: LmsIntegration;
  note: string;
  retriedRunIds: string[];
  syncedAssignmentIds: string[];
}): Record<string, number | string> {
  return {
    integrationId: input.integration.id,
    integrationName: input.integration.name,
    retriedRuns: input.retriedRunIds.length,
    syncedAssignments: input.syncedAssignmentIds.length,
    completedChecklistItems: input.completedChecklistItemIds.length,
    note: input.note
  };
}

export async function runLocalLmsReadinessHardening({
  buildLmsSyncQueue,
  buildProcurementReadiness,
  buildTrustEvidence,
  getSnapshot,
  input = {},
  recordReadinessAudit,
  retryLmsSyncRun,
  syncAssignmentToLms,
  updateImplementationChecklistItem
}: RunLocalLmsReadinessHardeningInput): Promise<HardenEnterpriseLmsReadinessResult> {
  const initialSnapshot = getSnapshot();
  const note = input.note?.trim() || defaultLocalLmsReadinessNote(initialSnapshot);
  const integration = requireLocalConnectedLmsIntegration(initialSnapshot, input);
  let currentSnapshot = initialSnapshot;
  const retriedRunIds: string[] = [];

  if (input.retryFailedRuns !== false) {
    for (const run of selectLocalRetryableLmsSyncRuns(currentSnapshot.lmsSyncRuns)) {
      currentSnapshot = await retryLmsSyncRun({
        runId: run.id,
        integrationId: integration.id
      });
      retriedRunIds.push(run.id);
    }
  }

  const syncedAssignmentIds: string[] = [];

  if (input.syncDeliveredAssignments !== false) {
    for (const assignment of selectLocalAssignmentsReadyForLmsSync(currentSnapshot)) {
      currentSnapshot = await syncAssignmentToLms({
        assignmentId: assignment.id,
        integrationId: integration.id
      });
      syncedAssignmentIds.push(assignment.id);
    }
  }

  const completedChecklistItemIds: string[] = [];

  if (input.completeChecklist !== false) {
    for (const item of selectLocalIncompleteLmsChecklistItems(currentSnapshot)) {
      currentSnapshot = await updateImplementationChecklistItem({
        id: item.id,
        status: "completed"
      });
      completedChecklistItemIds.push(item.id);
    }
  }

  recordReadinessAudit({
    snapshot: currentSnapshot,
    metadata: buildLocalLmsReadinessAuditMetadata({
      completedChecklistItemIds,
      integration,
      note,
      retriedRunIds,
      syncedAssignmentIds
    })
  });

  return {
    snapshot: currentSnapshot,
    integrationId: integration.id,
    syncedAssignmentIds,
    retriedRunIds,
    completedChecklistItemIds,
    lmsSyncQueue: buildLmsSyncQueue(currentSnapshot),
    procurementReadiness: buildProcurementReadiness(),
    trustEvidence: buildTrustEvidence()
  };
}
