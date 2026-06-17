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
    actor: LmsReadinessActor
  ) => Promise<EnterpriseSnapshot>;
  syncAssignmentToLms: (
    input: SyncAssignmentToLmsInput,
    actor: LmsReadinessActor
  ) => Promise<EnterpriseSnapshot>;
  updateImplementationChecklistItem: (
    input: UpdateImplementationChecklistItemInput,
    actor: LmsReadinessActor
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
  syncedAssignmentIds: string[];
}

export function defaultLmsReadinessNote(input: { actorName: string }): string {
  return `LMS readiness hardened by ${input.actorName}; retryable sync issues and ready classroom assignments were reconciled.`;
}

export async function runLmsReadinessWorkflow(input: {
  actor: LmsReadinessActor;
  dependencies: LmsReadinessWorkflowDependencies;
  integration: LmsIntegration;
  request: HardenEnterpriseLmsReadinessInput;
}): Promise<LmsReadinessWorkflowResult> {
  let currentState = await input.dependencies.loadState();
  const retriedRunIds: string[] = [];

  if (input.request.retryFailedRuns !== false) {
    for (const run of retryableLmsSyncRuns(currentState.snapshot.lmsSyncRuns)) {
      await input.dependencies.retryLmsSyncRun(
        {
          runId: run.id,
          integrationId: input.integration.id
        },
        input.actor
      );
      retriedRunIds.push(run.id);
    }
  }

  currentState = await input.dependencies.loadState();
  const syncedAssignmentIds: string[] = [];

  if (input.request.syncDeliveredAssignments !== false) {
    for (const assignment of assignmentsReadyForLmsSync(currentState.snapshot)) {
      await input.dependencies.syncAssignmentToLms(
        {
          assignmentId: assignment.id,
          integrationId: input.integration.id
        },
        input.actor
      );
      syncedAssignmentIds.push(assignment.id);
    }
  }

  currentState = await input.dependencies.loadState();
  const completedChecklistItemIds: string[] = [];

  if (input.request.completeChecklist !== false) {
    for (const item of incompleteLmsChecklistItems(currentState.snapshot)) {
      await input.dependencies.updateImplementationChecklistItem(
        {
          id: item.id,
          status: "completed"
        },
        input.actor
      );
      completedChecklistItemIds.push(item.id);
    }
  }

  return {
    completedChecklistItemIds,
    retriedRunIds,
    syncedAssignmentIds
  };
}

export async function runEnterpriseLmsReadinessHardeningWorkflow<
  Actor extends LmsReadinessActor
>(input: {
  actor: Actor;
  dependencies: EnterpriseLmsReadinessHardeningWorkflowDependencies<Actor>;
  request: HardenEnterpriseLmsReadinessInput;
}): Promise<HardenEnterpriseLmsReadinessResult> {
  const note = input.request.note?.trim() || defaultLmsReadinessNote({
    actorName: input.actor.name
  });
  const currentState = await input.dependencies.loadState();
  input.dependencies.assertTenantScoped(input.actor, currentState.snapshot.tenant.id);

  const integration = requireConnectedLmsIntegration({
    integrationId: input.request.integrationId,
    snapshot: currentState.snapshot
  });
  const workflow = await runLmsReadinessWorkflow({
    actor: input.actor,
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
    auditLog: [
      input.dependencies.createAuditLogEntry(
        input.actor,
        "lms.readiness_hardened",
        "enterprise",
        stateToUpdate.snapshot.tenant.id,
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
