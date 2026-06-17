import type {
  AuditAction,
  AuditLogEntry,
  EnterpriseProcurementReadinessPacket,
  EnterpriseRole,
  EnterpriseSnapshot,
  HardenEnterpriseLmsReadinessInput,
  HardenEnterpriseLmsReadinessResult,
  LmsIntegration,
  RetryLmsSyncRunInput,
  SyncAssignmentToLmsInput,
  EnterpriseTrustEvidencePacket,
  UpdateImplementationChecklistItemInput
} from "../../src/features/enterprise/types";
import type { EnterpriseStateFile } from "./enterpriseStateTypes";
import {
  assignmentsReadyForLmsSync,
  buildLmsSyncQueueSummary,
  incompleteLmsChecklistItems,
  lmsReadinessHardenedAuditMetadata,
  requireConnectedLmsIntegration,
  retryableLmsSyncRuns
} from "./enterpriseLmsSync";

export interface LmsReadinessActor {
  id: string;
  tenantId: string;
  name: string;
  email?: string;
  roles: EnterpriseRole[];
  organizationUnitId?: string;
  roleOverride?: EnterpriseRole;
  sessionId?: string;
  requestId?: string;
  ipAddress?: string;
  userAgent?: string;
}

export interface LmsReadinessWorkflowDependencies {
  loadState: () => Promise<EnterpriseStateFile>;
  retryLmsSyncRun: (
    input: RetryLmsSyncRunInput,
    actor: LmsReadinessActor,
    baseSnapshot?: EnterpriseSnapshot
  ) => Promise<EnterpriseSnapshot>;
  syncAssignmentToLms: (
    input: SyncAssignmentToLmsInput,
    actor: LmsReadinessActor,
    baseSnapshot?: EnterpriseSnapshot
  ) => Promise<EnterpriseSnapshot>;
  updateImplementationChecklistItem: (
    input: UpdateImplementationChecklistItemInput,
    actor: LmsReadinessActor,
    baseSnapshot?: EnterpriseSnapshot
  ) => Promise<EnterpriseSnapshot>;
}

export interface EnterpriseLmsReadinessHardeningWorkflowDependencies<
  Actor extends LmsReadinessActor
> extends LmsReadinessWorkflowDependencies {
  assertTenantScoped: (actor: Actor, tenantId?: string) => void;
  buildEnterpriseProcurementReadinessPacket: (
    snapshot: EnterpriseSnapshot,
    auditLog: AuditLogEntry[]
  ) => EnterpriseProcurementReadinessPacket;
  buildEnterpriseTrustEvidencePacket: (
    snapshot: EnterpriseSnapshot,
    auditLog: AuditLogEntry[]
  ) => EnterpriseTrustEvidencePacket;
  createAuditLogEntry: (
    actor: Actor,
    action: AuditAction,
    entityType: AuditLogEntry["entityType"],
    entityId?: string,
    metadata?: AuditLogEntry["metadata"]
  ) => AuditLogEntry;
  updateState: (
    mutator: (state: EnterpriseStateFile) => EnterpriseStateFile
  ) => Promise<EnterpriseStateFile>;
}

export interface LmsReadinessWorkflowResult {
  completedChecklistItemIds: string[];
  retriedRunIds: string[];
  snapshot: EnterpriseSnapshot;
  syncedAssignmentIds: string[];
}

export function defaultLmsReadinessNote(input: { actorName: string }): string {
  return `LMS readiness hardened by ${input.actorName}; retryable sync issues and ready classroom assignments were reconciled.`;
}

export async function runLmsReadinessWorkflow(input: {
  actor: LmsReadinessActor;
  baseSnapshot?: EnterpriseSnapshot;
  dependencies: LmsReadinessWorkflowDependencies;
  integration: LmsIntegration;
  request: HardenEnterpriseLmsReadinessInput;
}): Promise<LmsReadinessWorkflowResult> {
  let currentState = await input.dependencies.loadState();
  let workflowSnapshot = input.baseSnapshot ?? currentState.snapshot;
  const retriedRunIds: string[] = [];

  if (input.request.retryFailedRuns !== false) {
    for (const run of retryableLmsSyncRuns(workflowSnapshot.lmsSyncRuns)) {
      workflowSnapshot = await input.dependencies.retryLmsSyncRun(
        {
          runId: run.id,
          integrationId: input.integration.id
        },
        input.actor,
        workflowSnapshot
      );
      retriedRunIds.push(run.id);
    }
  }

  currentState = await input.dependencies.loadState();
  workflowSnapshot = input.baseSnapshot ? workflowSnapshot : currentState.snapshot;
  const syncedAssignmentIds: string[] = [];

  if (input.request.syncDeliveredAssignments !== false) {
    for (const assignment of assignmentsReadyForLmsSync(workflowSnapshot)) {
      workflowSnapshot = await input.dependencies.syncAssignmentToLms(
        {
          assignmentId: assignment.id,
          integrationId: input.integration.id
        },
        input.actor,
        workflowSnapshot
      );
      syncedAssignmentIds.push(assignment.id);
    }
  }

  currentState = await input.dependencies.loadState();
  workflowSnapshot = input.baseSnapshot ? workflowSnapshot : currentState.snapshot;
  const completedChecklistItemIds: string[] = [];

  if (input.request.completeChecklist !== false) {
    for (const item of incompleteLmsChecklistItems(workflowSnapshot)) {
      workflowSnapshot = await input.dependencies.updateImplementationChecklistItem(
        {
          id: item.id,
          status: "completed"
        },
        input.actor,
        workflowSnapshot
      );
      completedChecklistItemIds.push(item.id);
    }
  }

  return {
    completedChecklistItemIds,
    retriedRunIds,
    snapshot: workflowSnapshot,
    syncedAssignmentIds
  };
}

export async function runEnterpriseLmsReadinessHardeningWorkflow<
  Actor extends LmsReadinessActor
>(input: {
  actor: Actor;
  baseSnapshot?: EnterpriseSnapshot;
  dependencies: EnterpriseLmsReadinessHardeningWorkflowDependencies<Actor>;
  request: HardenEnterpriseLmsReadinessInput;
}): Promise<HardenEnterpriseLmsReadinessResult> {
  const note = input.request.note?.trim() || defaultLmsReadinessNote({
    actorName: input.actor.name
  });
  const currentState = await input.dependencies.loadState();
  const baselineSnapshot = input.baseSnapshot ?? currentState.snapshot;
  input.dependencies.assertTenantScoped(input.actor, baselineSnapshot.tenant.id);

  const integration = requireConnectedLmsIntegration({
    integrationId: input.request.integrationId,
    snapshot: baselineSnapshot
  });
  const workflow = await runLmsReadinessWorkflow({
    actor: input.actor,
    baseSnapshot: baselineSnapshot,
    dependencies: {
      loadState: input.dependencies.loadState,
      retryLmsSyncRun: input.dependencies.retryLmsSyncRun,
      syncAssignmentToLms: input.dependencies.syncAssignmentToLms,
      updateImplementationChecklistItem: input.dependencies.updateImplementationChecklistItem
    },
    integration,
    request: input.request
  });

  const finalState = await input.dependencies.updateState((stateToUpdate) => ({
    ...stateToUpdate,
    snapshot: workflow.snapshot,
    auditLog: [
      input.dependencies.createAuditLogEntry(
        input.actor,
        "lms.readiness_hardened",
        "enterprise",
        workflow.snapshot.tenant.id,
        lmsReadinessHardenedAuditMetadata({
          completedChecklistItemIds: workflow.completedChecklistItemIds,
          integration,
          note,
          retriedRunIds: workflow.retriedRunIds,
          syncedAssignmentIds: workflow.syncedAssignmentIds
        })
      ),
      ...stateToUpdate.auditLog
    ]
  }));

  return {
    snapshot: finalState.snapshot,
    integrationId: integration.id,
    syncedAssignmentIds: workflow.syncedAssignmentIds,
    retriedRunIds: workflow.retriedRunIds,
    completedChecklistItemIds: workflow.completedChecklistItemIds,
    lmsSyncQueue: buildLmsSyncQueueSummary(finalState.snapshot),
    procurementReadiness: input.dependencies.buildEnterpriseProcurementReadinessPacket(
      finalState.snapshot,
      finalState.auditLog
    ),
    trustEvidence: input.dependencies.buildEnterpriseTrustEvidencePacket(
      finalState.snapshot,
      finalState.auditLog
    )
  };
}
