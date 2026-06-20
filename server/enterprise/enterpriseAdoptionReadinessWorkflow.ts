import type {
  AuditAction,
  AuditLogEntry,
  EnterpriseProcurementReadinessPacket,
  HardenEnterpriseAdoptionReadinessInput,
  HardenEnterpriseAdoptionReadinessResult,
  HardenEnterpriseLaunchApprovalResult,
  HardenEnterpriseLmsReadinessResult,
  LaunchEvidencePacket,
  EnterpriseSnapshot,
  EnterpriseTrustEvidencePacket,
  UpdateAssignmentDeliveryInput,
  UpdateCustomerSuccessMilestoneInput,
  UpdateTenantSecurityInput
} from "../../src/features/enterprise/types";
import { EnterpriseRepositoryError } from "./enterpriseErrors";
import type { EnterpriseStateFile } from "./enterpriseStateStore";
import {
  adoptionAssignmentPreparationAuditPayloads,
  adoptionAssignmentsToPrepare,
  adoptionAssignmentsToPublish,
  adoptionLmsIntegration,
  adoptionReadinessNote,
  adoptionReadinessMilestoneIds,
  applyAdoptionAssignmentPreparation,
  shouldHardenAdoptionLms
} from "./enterpriseAdoptionReadinessHardening";
import {
  validateAdoptionReadinessWorkflowNote,
  validateHardenEnterpriseAdoptionReadinessInput
} from "./enterpriseLaunchReadinessValidation";
import {
  isEnterpriseProductionRuntime,
  shouldUsePostgresEnterpriseState
} from "./enterpriseRuntimeBackend";

export interface AdoptionReadinessWorkflowActor {
  id: string;
  tenantId: string;
  name: string;
}

export interface AdoptionReadinessWorkflowDependencies<Actor extends AdoptionReadinessWorkflowActor> {
  assertTenantScoped: (actor: Actor, tenantId?: string) => void;
  createAuditLogEntry: (
    actor: Actor,
    action: AuditAction,
    entityType: AuditLogEntry["entityType"],
    entityId?: string,
    metadata?: AuditLogEntry["metadata"]
  ) => AuditLogEntry;
  hardenEnterpriseLmsReadiness: (
    input: {
      completeChecklist: boolean;
      integrationId?: string;
      note: string;
      retryFailedRuns: boolean;
      syncDeliveredAssignments: boolean;
    },
    actor: Actor,
    baseSnapshot?: EnterpriseSnapshot
  ) => Promise<HardenEnterpriseLmsReadinessResult>;
  isConflictError: (error: unknown) => boolean;
  loadState: () => Promise<EnterpriseStateFile>;
  persistAdoptionAssignmentPreparationToPostgres?: (input: {
    auditLog: AuditLogEntry[];
    snapshot: EnterpriseSnapshot;
  }) => Promise<EnterpriseSnapshot>;
  updateAssignmentDelivery: (
    input: UpdateAssignmentDeliveryInput,
    actor: Actor,
    baseSnapshot?: EnterpriseSnapshot
  ) => Promise<unknown>;
  updateCustomerSuccessMilestone: (
    input: UpdateCustomerSuccessMilestoneInput,
    actor: Actor,
    baseSnapshot?: EnterpriseSnapshot
  ) => Promise<unknown>;
  updateState: (
    mutator: (state: EnterpriseStateFile) => EnterpriseStateFile
  ) => Promise<EnterpriseStateFile>;
  updateTenantSecurityPolicy: (
    input: UpdateTenantSecurityInput,
    actor: Actor,
    baseSnapshot?: EnterpriseSnapshot
  ) => Promise<unknown>;
}

export interface AdoptionReadinessWorkflowResult {
  completedMilestoneIds: string[];
  lmsReadiness?: HardenEnterpriseLmsReadinessResult;
  publishedAssignmentIds: string[];
  skippedAssignmentIds: string[];
}

export interface EnterpriseAdoptionReadinessHardeningDependencies<
  Actor extends AdoptionReadinessWorkflowActor
> extends AdoptionReadinessWorkflowDependencies<Actor> {
  buildEnterpriseLaunchEvidencePacket: (
    snapshot: EnterpriseSnapshot,
    auditLog: AuditLogEntry[]
  ) => LaunchEvidencePacket;
  buildEnterpriseProcurementReadinessPacket: (
    snapshot: EnterpriseSnapshot,
    auditLog: AuditLogEntry[]
  ) => EnterpriseProcurementReadinessPacket;
  buildEnterpriseTrustEvidencePacket: (
    snapshot: EnterpriseSnapshot,
    auditLog: AuditLogEntry[]
  ) => EnterpriseTrustEvidencePacket;
  hardenEnterpriseLaunchApproval: (
    input: HardenEnterpriseAdoptionReadinessInput,
    actor: Actor,
    baseSnapshot?: EnterpriseSnapshot
  ) => Promise<HardenEnterpriseLaunchApprovalResult>;
}

function snapshotFromWorkflowResult(
  result: unknown,
  fallbackSnapshot: EnterpriseSnapshot
): EnterpriseSnapshot {
  if (!result || typeof result !== "object") {
    return fallbackSnapshot;
  }

  if ("snapshot" in result && typeof (result as { snapshot?: unknown }).snapshot === "object") {
    return (result as { snapshot: EnterpriseSnapshot }).snapshot;
  }

  return "tenant" in result ? result as EnterpriseSnapshot : fallbackSnapshot;
}

function shouldUsePostgresAuthoritativeAdoptionReadinessHardening(): boolean {
  return isEnterpriseProductionRuntime() && shouldUsePostgresEnterpriseState();
}

function assertAdoptionReadinessHardeningAuthority(input: {
  baseSnapshot?: EnterpriseSnapshot;
  persistAdoptionAssignmentPreparationToPostgres?: (input: {
    auditLog: AuditLogEntry[];
    snapshot: EnterpriseSnapshot;
  }) => Promise<EnterpriseSnapshot>;
}): boolean {
  if (!shouldUsePostgresAuthoritativeAdoptionReadinessHardening()) {
    return false;
  }

  if (!input.baseSnapshot || !input.persistAdoptionAssignmentPreparationToPostgres) {
    throw new EnterpriseRepositoryError(
      503,
      "PostgreSQL-authoritative adoption readiness hardening requires a PostgreSQL-backed base snapshot and persistence dependency."
    );
  }

  return true;
}

export async function completeAdoptionReadinessMilestones<Actor extends AdoptionReadinessWorkflowActor>(
  input: {
    actor: Actor;
    note: string;
    request: HardenEnterpriseAdoptionReadinessInput;
    dependencies: Pick<
      AdoptionReadinessWorkflowDependencies<Actor>,
      "assertTenantScoped" | "updateCustomerSuccessMilestone"
    >;
    baseSnapshot: EnterpriseSnapshot;
  }
): Promise<{ completedMilestoneIds: string[]; snapshot: EnterpriseSnapshot }> {
  const request = validateHardenEnterpriseAdoptionReadinessInput(input.request);
  const note = validateAdoptionReadinessWorkflowNote(input.note);
  input.dependencies.assertTenantScoped(input.actor, input.baseSnapshot.tenant.id);
  const milestoneIds = adoptionReadinessMilestoneIds(request);
  const completedMilestoneIds: string[] = [];
  let workflowSnapshot = input.baseSnapshot;

  for (const milestone of workflowSnapshot.customerSuccessPlan.milestones) {
    if (!milestoneIds.has(milestone.id) || milestone.status === "completed") {
      continue;
    }

    workflowSnapshot = snapshotFromWorkflowResult(
      await input.dependencies.updateCustomerSuccessMilestone(
        {
          id: milestone.id,
          status: "completed",
          note
        },
        input.actor,
        workflowSnapshot
      ),
      workflowSnapshot
    );
    completedMilestoneIds.push(milestone.id);
  }

  return {
    completedMilestoneIds,
    snapshot: workflowSnapshot
  };
}

export async function publishAdoptionReadinessAssignments<Actor extends AdoptionReadinessWorkflowActor>(
  input: {
    actor: Actor;
    note: string;
    request: HardenEnterpriseAdoptionReadinessInput;
    dependencies: Pick<
      AdoptionReadinessWorkflowDependencies<Actor>,
      | "createAuditLogEntry"
      | "assertTenantScoped"
      | "isConflictError"
      | "loadState"
      | "persistAdoptionAssignmentPreparationToPostgres"
      | "updateAssignmentDelivery"
      | "updateState"
      | "updateTenantSecurityPolicy"
    >;
    baseSnapshot: EnterpriseSnapshot;
  }
): Promise<{
  publishedAssignmentIds: string[];
  skippedAssignmentIds: string[];
  snapshot: EnterpriseSnapshot;
  auditLog: AuditLogEntry[];
}> {
  const request = validateHardenEnterpriseAdoptionReadinessInput(input.request);
  const note = validateAdoptionReadinessWorkflowNote(input.note);
  input.dependencies.assertTenantScoped(input.actor, input.baseSnapshot.tenant.id);
  const usePostgresAuthoritativePersistence =
    assertAdoptionReadinessHardeningAuthority({
      baseSnapshot: input.baseSnapshot,
      persistAdoptionAssignmentPreparationToPostgres:
        input.dependencies.persistAdoptionAssignmentPreparationToPostgres
    });
  const publishedAssignmentIds: string[] = [];
  const skippedAssignmentIds: string[] = [];
  let auditLog: AuditLogEntry[] = [];
  let workflowSnapshot = input.baseSnapshot;

  if (request.publishAssignments === false) {
    return {
      publishedAssignmentIds,
      skippedAssignmentIds,
      snapshot: workflowSnapshot,
      auditLog
    };
  }

  if (!workflowSnapshot.securityPolicy.allowStudentSelfAccess) {
    workflowSnapshot = snapshotFromWorkflowResult(
      await input.dependencies.updateTenantSecurityPolicy(
        {
          ...workflowSnapshot.securityPolicy,
          allowStudentSelfAccess: true
        },
        input.actor,
        workflowSnapshot
      ),
      workflowSnapshot
    );
  }

  const assignmentsToPublish = adoptionAssignmentsToPublish(workflowSnapshot.assignments);
  const now = new Date().toISOString();
  const assignmentsToPrepare = adoptionAssignmentsToPrepare(assignmentsToPublish, now);

  if (assignmentsToPrepare.length) {
    const assignmentPreparationAuditPayloads = adoptionAssignmentPreparationAuditPayloads({
      assignments: assignmentsToPrepare,
      note,
      now
    });
    auditLog = assignmentPreparationAuditPayloads.map((payload) =>
      input.dependencies.createAuditLogEntry(
        input.actor,
        "assignment.adoption_prepared",
        "assignment",
        payload.assignmentId,
        payload.metadata
      )
    );

    if (usePostgresAuthoritativePersistence) {
      const preparation = applyAdoptionAssignmentPreparation({
        assignmentIds: assignmentsToPrepare.map((assignment) => assignment.id),
        now,
        snapshot: workflowSnapshot
      });
      workflowSnapshot =
        await input.dependencies.persistAdoptionAssignmentPreparationToPostgres!({
          auditLog,
          snapshot: preparation.snapshot
        });
      input.dependencies.assertTenantScoped(input.actor, workflowSnapshot.tenant.id);
    } else {
      const preparedState = await input.dependencies.updateState((stateToUpdate) => {
        const preparation = applyAdoptionAssignmentPreparation({
          assignmentIds: assignmentsToPrepare.map((assignment) => assignment.id),
          now,
          snapshot: workflowSnapshot
        });

        return {
          ...stateToUpdate,
          snapshot: preparation.snapshot,
          auditLog: [
            ...auditLog,
            ...stateToUpdate.auditLog
          ]
        };
      });
      workflowSnapshot = preparedState.snapshot;
    }
  }

  for (const assignment of assignmentsToPublish) {
    try {
      workflowSnapshot = snapshotFromWorkflowResult(
        await input.dependencies.updateAssignmentDelivery(
          {
            assignmentId: assignment.id,
            action: "publish",
            note
          },
          input.actor,
          workflowSnapshot
        ),
        workflowSnapshot
      );
      publishedAssignmentIds.push(assignment.id);
    } catch (error) {
      if (input.dependencies.isConflictError(error)) {
        skippedAssignmentIds.push(assignment.id);
        continue;
      }

      throw error;
    }
  }

  return {
    publishedAssignmentIds,
    skippedAssignmentIds,
    snapshot: workflowSnapshot,
    auditLog
  };
}

export async function hardenAdoptionReadinessLms<Actor extends AdoptionReadinessWorkflowActor>(
  input: {
    actor: Actor;
    note: string;
    request: HardenEnterpriseAdoptionReadinessInput;
    dependencies: Pick<
      AdoptionReadinessWorkflowDependencies<Actor>,
      "assertTenantScoped" | "hardenEnterpriseLmsReadiness" | "loadState"
    >;
    baseSnapshot: EnterpriseSnapshot;
  }
): Promise<HardenEnterpriseLmsReadinessResult | undefined> {
  const request = validateHardenEnterpriseAdoptionReadinessInput(input.request);
  const note = validateAdoptionReadinessWorkflowNote(input.note);
  input.dependencies.assertTenantScoped(input.actor, input.baseSnapshot.tenant.id);
  const connectedLmsIntegration = adoptionLmsIntegration({
    integrations: input.baseSnapshot.integrations,
    lmsIntegrationId: request.lmsIntegrationId
  });

  if (
    !shouldHardenAdoptionLms({
      connectedLmsIntegration,
      lmsIntegrationId: request.lmsIntegrationId,
      syncAssignmentsToLms: request.syncAssignmentsToLms
    })
  ) {
    return undefined;
  }

  return input.dependencies.hardenEnterpriseLmsReadiness(
    {
      integrationId: request.lmsIntegrationId ?? connectedLmsIntegration?.id,
      note,
      retryFailedRuns: true,
      syncDeliveredAssignments: true,
      completeChecklist: true
    },
    input.actor,
    input.baseSnapshot
  );
}

export async function runAdoptionReadinessWorkflow<Actor extends AdoptionReadinessWorkflowActor>(
  input: {
    actor: Actor;
    baseAuditLog?: AuditLogEntry[];
    baseSnapshot?: EnterpriseSnapshot;
    note: string;
    request: HardenEnterpriseAdoptionReadinessInput;
    dependencies: AdoptionReadinessWorkflowDependencies<Actor>;
  }
): Promise<
  AdoptionReadinessWorkflowResult & {
    auditLog: AuditLogEntry[];
    snapshot: EnterpriseSnapshot;
  }
> {
  const request = validateHardenEnterpriseAdoptionReadinessInput(input.request);
  const note = validateAdoptionReadinessWorkflowNote(input.note);
  const usePostgresAuthoritativePersistence =
    assertAdoptionReadinessHardeningAuthority({
      baseSnapshot: input.baseSnapshot,
      persistAdoptionAssignmentPreparationToPostgres:
        input.dependencies.persistAdoptionAssignmentPreparationToPostgres
    });
  const currentState = usePostgresAuthoritativePersistence
    ? undefined
    : input.baseSnapshot
      ? undefined
      : await input.dependencies.loadState();
  let evidenceAuditLog = input.baseAuditLog ?? currentState?.auditLog ?? [];
  let workflowSnapshot = input.baseSnapshot ?? currentState!.snapshot;
  input.dependencies.assertTenantScoped(input.actor, workflowSnapshot.tenant.id);
  const workflowInput = {
    actor: input.actor,
    dependencies: input.dependencies,
    note,
    request
  };
  const milestoneResult = await completeAdoptionReadinessMilestones({
    ...workflowInput,
    baseSnapshot: workflowSnapshot
  });
  workflowSnapshot = milestoneResult.snapshot;
  const {
    auditLog: assignmentPreparationAuditLog,
    publishedAssignmentIds,
    skippedAssignmentIds,
    snapshot
  } = await publishAdoptionReadinessAssignments({
    ...workflowInput,
    baseSnapshot: workflowSnapshot
  });
  workflowSnapshot = snapshot;
  evidenceAuditLog = [...assignmentPreparationAuditLog, ...evidenceAuditLog];
  const lmsReadiness = await hardenAdoptionReadinessLms({
    ...workflowInput,
    baseSnapshot: workflowSnapshot
  });
  workflowSnapshot = lmsReadiness?.snapshot ?? workflowSnapshot;
  input.dependencies.assertTenantScoped(input.actor, workflowSnapshot.tenant.id);

  return {
    completedMilestoneIds: milestoneResult.completedMilestoneIds,
    publishedAssignmentIds,
    skippedAssignmentIds,
    lmsReadiness,
    auditLog: evidenceAuditLog,
    snapshot: workflowSnapshot
  };
}

export async function runEnterpriseAdoptionReadinessHardeningWorkflow<
  Actor extends AdoptionReadinessWorkflowActor
>(input: {
  actor: Actor;
  baseAuditLog?: EnterpriseStateFile["auditLog"];
  baseSnapshot?: EnterpriseSnapshot;
  dependencies: EnterpriseAdoptionReadinessHardeningDependencies<Actor>;
  request: HardenEnterpriseAdoptionReadinessInput;
}): Promise<HardenEnterpriseAdoptionReadinessResult> {
  const request = validateHardenEnterpriseAdoptionReadinessInput(input.request);
  const note = adoptionReadinessNote({
    actorName: input.actor.name,
    note: request.note
  });
  const validatedNote = validateAdoptionReadinessWorkflowNote(note);
  const usePostgresAuthoritativePersistence =
    assertAdoptionReadinessHardeningAuthority({
      baseSnapshot: input.baseSnapshot,
      persistAdoptionAssignmentPreparationToPostgres:
        input.dependencies.persistAdoptionAssignmentPreparationToPostgres
    });
  const currentState = usePostgresAuthoritativePersistence
    ? undefined
    : input.baseSnapshot
      ? undefined
      : await input.dependencies.loadState();
  const authorizationSnapshot = input.baseSnapshot ?? currentState!.snapshot;
  let evidenceAuditLog = input.baseAuditLog ?? currentState?.auditLog ?? [];
  input.dependencies.assertTenantScoped(input.actor, authorizationSnapshot.tenant.id);
  const launchApproval = await input.dependencies.hardenEnterpriseLaunchApproval(
    {
      acknowledgeCriticalRisks: request.acknowledgeCriticalRisks,
      acknowledgeWarnings: request.acknowledgeWarnings,
      activateBilling: request.activateBilling,
      note: validatedNote
    },
    input.actor,
    authorizationSnapshot
  );
  input.dependencies.assertTenantScoped(input.actor, launchApproval.snapshot.tenant.id);
  const workflow = await runAdoptionReadinessWorkflow({
    actor: input.actor,
    baseAuditLog: evidenceAuditLog,
    baseSnapshot: launchApproval.snapshot,
    note: validatedNote,
    request,
    dependencies: input.dependencies
  });
  input.dependencies.assertTenantScoped(input.actor, workflow.snapshot.tenant.id);
  evidenceAuditLog = workflow.auditLog;
  let finalState: EnterpriseStateFile;
  if (usePostgresAuthoritativePersistence) {
    finalState = {
      auditLog: evidenceAuditLog,
      schemaVersion: 1,
      snapshot: workflow.snapshot,
      updatedAt: new Date().toISOString()
    };
  } else {
    const latestState = await input.dependencies.loadState();
    input.dependencies.assertTenantScoped(input.actor, latestState.snapshot.tenant.id);
    finalState = {
      ...latestState,
      snapshot: workflow.snapshot
    };
  }
  input.dependencies.assertTenantScoped(input.actor, finalState.snapshot.tenant.id);

  return {
    snapshot: finalState.snapshot,
    completedMilestoneIds: workflow.completedMilestoneIds,
    publishedAssignmentIds: workflow.publishedAssignmentIds,
    skippedAssignmentIds: workflow.skippedAssignmentIds,
    lmsReadiness: workflow.lmsReadiness,
    launchApproval,
    launchEvidence: input.dependencies.buildEnterpriseLaunchEvidencePacket(
      finalState.snapshot,
      finalState.auditLog
    ),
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
