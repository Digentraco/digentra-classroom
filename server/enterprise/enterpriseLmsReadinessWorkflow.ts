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
import { EnterpriseRepositoryError } from "./enterpriseErrors";
import { validateHardenEnterpriseLmsReadinessInput } from "./enterpriseLearningValidation";
import {
  isEnterpriseProductionRuntime,
  shouldUsePostgresEnterpriseState
} from "./enterpriseRuntimeBackend";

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

export interface LmsReadinessWorkflowDependencies<
  Actor extends LmsReadinessActor = LmsReadinessActor
> {
  assertTenantScoped: (actor: Actor, tenantId?: string) => void;
  loadState: () => Promise<EnterpriseStateFile>;
  retryLmsSyncRun: (
    input: RetryLmsSyncRunInput,
    actor: Actor,
    baseSnapshot?: EnterpriseSnapshot
  ) => Promise<EnterpriseSnapshot>;
  syncAssignmentToLms: (
    input: SyncAssignmentToLmsInput,
    actor: Actor,
    baseSnapshot?: EnterpriseSnapshot
  ) => Promise<EnterpriseSnapshot>;
  updateImplementationChecklistItem: (
    input: UpdateImplementationChecklistItemInput,
    actor: Actor,
    baseSnapshot?: EnterpriseSnapshot
  ) => Promise<EnterpriseSnapshot>;
}

export interface EnterpriseLmsReadinessHardeningWorkflowDependencies<
  Actor extends LmsReadinessActor
> extends LmsReadinessWorkflowDependencies<Actor> {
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
  persistLmsReadinessMutationToPostgres?: (input: {
    auditLog: AuditLogEntry[];
    snapshot: EnterpriseSnapshot;
  }) => Promise<EnterpriseSnapshot>;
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

function assertLmsReadinessSnapshotTenantScoped<Actor extends LmsReadinessActor>(
  dependencies: Pick<LmsReadinessWorkflowDependencies<Actor>, "assertTenantScoped">,
  actor: Actor,
  snapshot: EnterpriseSnapshot
): void {
  dependencies.assertTenantScoped(actor, snapshot.tenant.id);
}

function shouldUsePostgresAuthoritativeLmsReadinessHardening(): boolean {
  return isEnterpriseProductionRuntime() && shouldUsePostgresEnterpriseState();
}

function assertLmsReadinessWorkflowAuthority(input: {
  baseSnapshot?: EnterpriseSnapshot;
}): boolean {
  if (!shouldUsePostgresAuthoritativeLmsReadinessHardening()) {
    return false;
  }

  if (!input.baseSnapshot) {
    throw new EnterpriseRepositoryError(
      503,
      "PostgreSQL-authoritative LMS readiness workflow requires a PostgreSQL-backed base snapshot."
    );
  }

  return true;
}

function assertLmsReadinessHardeningAuthority(input: {
  baseSnapshot?: EnterpriseSnapshot;
  persistLmsReadinessMutationToPostgres?: (input: {
    auditLog: AuditLogEntry[];
    snapshot: EnterpriseSnapshot;
  }) => Promise<EnterpriseSnapshot>;
}): boolean {
  if (!shouldUsePostgresAuthoritativeLmsReadinessHardening()) {
    return false;
  }

  if (!input.baseSnapshot || !input.persistLmsReadinessMutationToPostgres) {
    throw new EnterpriseRepositoryError(
      503,
      "PostgreSQL-authoritative LMS readiness hardening requires a PostgreSQL-backed base snapshot and persistence dependency."
    );
  }

  return true;
}

export async function runLmsReadinessWorkflow<Actor extends LmsReadinessActor>(input: {
  actor: Actor;
  baseSnapshot?: EnterpriseSnapshot;
  dependencies: LmsReadinessWorkflowDependencies<Actor>;
  integration: LmsIntegration;
  request: HardenEnterpriseLmsReadinessInput;
}): Promise<LmsReadinessWorkflowResult> {
  const request = validateHardenEnterpriseLmsReadinessInput(input.request);
  const usePostgresAuthoritativePersistence = assertLmsReadinessWorkflowAuthority({
    baseSnapshot: input.baseSnapshot
  });
  let currentState = usePostgresAuthoritativePersistence || input.baseSnapshot
    ? undefined
    : await input.dependencies.loadState();
  let workflowSnapshot = input.baseSnapshot ?? currentState!.snapshot;
  assertLmsReadinessSnapshotTenantScoped(
    input.dependencies,
    input.actor,
    workflowSnapshot
  );
  const retriedRunIds: string[] = [];

  if (request.retryFailedRuns !== false) {
    for (const run of retryableLmsSyncRuns(workflowSnapshot.lmsSyncRuns)) {
      const retriedSnapshot = await input.dependencies.retryLmsSyncRun(
        {
          runId: run.id,
          integrationId: input.integration.id
        },
        input.actor,
        workflowSnapshot
      );
      assertLmsReadinessSnapshotTenantScoped(
        input.dependencies,
        input.actor,
        retriedSnapshot
      );
      workflowSnapshot = retriedSnapshot;
      retriedRunIds.push(run.id);
    }
  }

  currentState = usePostgresAuthoritativePersistence || input.baseSnapshot
    ? undefined
    : await input.dependencies.loadState();
  workflowSnapshot = input.baseSnapshot ? workflowSnapshot : currentState!.snapshot;
  assertLmsReadinessSnapshotTenantScoped(
    input.dependencies,
    input.actor,
    workflowSnapshot
  );
  const syncedAssignmentIds: string[] = [];

  if (request.syncDeliveredAssignments !== false) {
    for (const assignment of assignmentsReadyForLmsSync(workflowSnapshot)) {
      const syncedSnapshot = await input.dependencies.syncAssignmentToLms(
        {
          assignmentId: assignment.id,
          integrationId: input.integration.id
        },
        input.actor,
        workflowSnapshot
      );
      assertLmsReadinessSnapshotTenantScoped(
        input.dependencies,
        input.actor,
        syncedSnapshot
      );
      workflowSnapshot = syncedSnapshot;
      syncedAssignmentIds.push(assignment.id);
    }
  }

  currentState = usePostgresAuthoritativePersistence || input.baseSnapshot
    ? undefined
    : await input.dependencies.loadState();
  workflowSnapshot = input.baseSnapshot ? workflowSnapshot : currentState!.snapshot;
  assertLmsReadinessSnapshotTenantScoped(
    input.dependencies,
    input.actor,
    workflowSnapshot
  );
  const completedChecklistItemIds: string[] = [];

  if (request.completeChecklist !== false) {
    for (const item of incompleteLmsChecklistItems(workflowSnapshot)) {
      const checklistSnapshot = await input.dependencies.updateImplementationChecklistItem(
        {
          id: item.id,
          status: "completed"
        },
        input.actor,
        workflowSnapshot
      );
      assertLmsReadinessSnapshotTenantScoped(
        input.dependencies,
        input.actor,
        checklistSnapshot
      );
      workflowSnapshot = checklistSnapshot;
      completedChecklistItemIds.push(item.id);
    }
  }
  assertLmsReadinessSnapshotTenantScoped(
    input.dependencies,
    input.actor,
    workflowSnapshot
  );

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
  baseAuditLog?: EnterpriseStateFile["auditLog"];
  baseSnapshot?: EnterpriseSnapshot;
  dependencies: EnterpriseLmsReadinessHardeningWorkflowDependencies<Actor>;
  request: HardenEnterpriseLmsReadinessInput;
}): Promise<HardenEnterpriseLmsReadinessResult> {
  const request = validateHardenEnterpriseLmsReadinessInput(input.request);
  const note = request.note?.trim() || defaultLmsReadinessNote({
    actorName: input.actor.name
  });
  const usePostgresAuthoritativePersistence =
    assertLmsReadinessHardeningAuthority({
      baseSnapshot: input.baseSnapshot,
      persistLmsReadinessMutationToPostgres:
        input.dependencies.persistLmsReadinessMutationToPostgres
    });
  const currentState = usePostgresAuthoritativePersistence
    ? undefined
    : await input.dependencies.loadState();
  const baselineSnapshot = input.baseSnapshot ?? currentState!.snapshot;
  let evidenceAuditLog = input.baseAuditLog ?? currentState?.auditLog ?? [];
  input.dependencies.assertTenantScoped(input.actor, baselineSnapshot.tenant.id);

  const integration = requireConnectedLmsIntegration({
    integrationId: request.integrationId,
    snapshot: baselineSnapshot
  });
  const workflow = await runLmsReadinessWorkflow({
    actor: input.actor,
    baseSnapshot: baselineSnapshot,
    dependencies: {
      assertTenantScoped: input.dependencies.assertTenantScoped,
      loadState: input.dependencies.loadState,
      retryLmsSyncRun: input.dependencies.retryLmsSyncRun,
      syncAssignmentToLms: input.dependencies.syncAssignmentToLms,
      updateImplementationChecklistItem: input.dependencies.updateImplementationChecklistItem
    },
    integration,
    request
  });
  assertLmsReadinessSnapshotTenantScoped(
    input.dependencies,
    input.actor,
    workflow.snapshot
  );

  const auditLog = [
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
    )
  ];
  let finalSnapshot: EnterpriseSnapshot;

  if (usePostgresAuthoritativePersistence) {
    finalSnapshot =
      await input.dependencies.persistLmsReadinessMutationToPostgres!({
        auditLog,
        snapshot: workflow.snapshot
      });
    evidenceAuditLog = [...auditLog, ...evidenceAuditLog];
  } else {
    const finalState = await input.dependencies.updateState((stateToUpdate) => ({
      ...stateToUpdate,
      snapshot: workflow.snapshot,
      auditLog: [
        ...auditLog,
        ...stateToUpdate.auditLog
      ]
    }));
    finalSnapshot = finalState.snapshot;
    evidenceAuditLog = finalState.auditLog;
  }
  assertLmsReadinessSnapshotTenantScoped(
    input.dependencies,
    input.actor,
    finalSnapshot
  );

  return {
    snapshot: finalSnapshot,
    integrationId: integration.id,
    syncedAssignmentIds: workflow.syncedAssignmentIds,
    retriedRunIds: workflow.retriedRunIds,
    completedChecklistItemIds: workflow.completedChecklistItemIds,
    lmsSyncQueue: buildLmsSyncQueueSummary(finalSnapshot),
    procurementReadiness: input.dependencies.buildEnterpriseProcurementReadinessPacket(
      finalSnapshot,
      evidenceAuditLog
    ),
    trustEvidence: input.dependencies.buildEnterpriseTrustEvidencePacket(
      finalSnapshot,
      evidenceAuditLog
    )
  };
}
