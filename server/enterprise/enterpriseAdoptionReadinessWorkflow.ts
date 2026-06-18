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

export interface AdoptionReadinessWorkflowActor {
  id: string;
  tenantId: string;
  name: string;
}

export interface AdoptionReadinessWorkflowDependencies<Actor extends AdoptionReadinessWorkflowActor> {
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

export async function completeAdoptionReadinessMilestones<Actor extends AdoptionReadinessWorkflowActor>(
  input: {
    actor: Actor;
    note: string;
    request: HardenEnterpriseAdoptionReadinessInput;
    dependencies: Pick<
      AdoptionReadinessWorkflowDependencies<Actor>,
      "updateCustomerSuccessMilestone"
    >;
    baseSnapshot: EnterpriseSnapshot;
  }
): Promise<{ completedMilestoneIds: string[]; snapshot: EnterpriseSnapshot }> {
  const milestoneIds = adoptionReadinessMilestoneIds(input.request);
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
          note: input.note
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
      | "isConflictError"
      | "loadState"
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
}> {
  const publishedAssignmentIds: string[] = [];
  const skippedAssignmentIds: string[] = [];
  let workflowSnapshot = input.baseSnapshot;

  if (input.request.publishAssignments === false) {
    return {
      publishedAssignmentIds,
      skippedAssignmentIds,
      snapshot: workflowSnapshot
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
      note: input.note,
      now
    });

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
          ...assignmentPreparationAuditPayloads.map((payload) =>
            input.dependencies.createAuditLogEntry(
              input.actor,
              "assignment.adoption_prepared",
              "assignment",
              payload.assignmentId,
              payload.metadata
            )
          ),
          ...stateToUpdate.auditLog
        ]
      };
    });
    workflowSnapshot = preparedState.snapshot;
  }

  for (const assignment of assignmentsToPublish) {
    try {
      workflowSnapshot = snapshotFromWorkflowResult(
        await input.dependencies.updateAssignmentDelivery(
          {
            assignmentId: assignment.id,
            action: "publish",
            note: input.note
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
    snapshot: workflowSnapshot
  };
}

export async function hardenAdoptionReadinessLms<Actor extends AdoptionReadinessWorkflowActor>(
  input: {
    actor: Actor;
    note: string;
    request: HardenEnterpriseAdoptionReadinessInput;
    dependencies: Pick<
      AdoptionReadinessWorkflowDependencies<Actor>,
      "hardenEnterpriseLmsReadiness" | "loadState"
    >;
    baseSnapshot: EnterpriseSnapshot;
  }
): Promise<HardenEnterpriseLmsReadinessResult | undefined> {
  const connectedLmsIntegration = adoptionLmsIntegration({
    integrations: input.baseSnapshot.integrations,
    lmsIntegrationId: input.request.lmsIntegrationId
  });

  if (
    !shouldHardenAdoptionLms({
      connectedLmsIntegration,
      lmsIntegrationId: input.request.lmsIntegrationId,
      syncAssignmentsToLms: input.request.syncAssignmentsToLms
    })
  ) {
    return undefined;
  }

  return input.dependencies.hardenEnterpriseLmsReadiness(
    {
      integrationId: input.request.lmsIntegrationId ?? connectedLmsIntegration?.id,
      note: input.note,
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
    baseSnapshot?: EnterpriseSnapshot;
    note: string;
    request: HardenEnterpriseAdoptionReadinessInput;
    dependencies: AdoptionReadinessWorkflowDependencies<Actor>;
  }
): Promise<AdoptionReadinessWorkflowResult & { snapshot: EnterpriseSnapshot }> {
  const currentState = await input.dependencies.loadState();
  let workflowSnapshot = input.baseSnapshot ?? currentState.snapshot;
  const milestoneResult = await completeAdoptionReadinessMilestones({
    ...input,
    baseSnapshot: workflowSnapshot
  });
  workflowSnapshot = milestoneResult.snapshot;
  const {
    publishedAssignmentIds,
    skippedAssignmentIds,
    snapshot
  } = await publishAdoptionReadinessAssignments({
    ...input,
    baseSnapshot: workflowSnapshot
  });
  workflowSnapshot = snapshot;
  const lmsReadiness = await hardenAdoptionReadinessLms({
    ...input,
    baseSnapshot: workflowSnapshot
  });
  workflowSnapshot = lmsReadiness?.snapshot ?? workflowSnapshot;

  return {
    completedMilestoneIds: milestoneResult.completedMilestoneIds,
    publishedAssignmentIds,
    skippedAssignmentIds,
    lmsReadiness,
    snapshot: workflowSnapshot
  };
}

export async function runEnterpriseAdoptionReadinessHardeningWorkflow<
  Actor extends AdoptionReadinessWorkflowActor
>(input: {
  actor: Actor;
  baseSnapshot?: EnterpriseSnapshot;
  dependencies: EnterpriseAdoptionReadinessHardeningDependencies<Actor>;
  request: HardenEnterpriseAdoptionReadinessInput;
}): Promise<HardenEnterpriseAdoptionReadinessResult> {
  const note = adoptionReadinessNote({
    actorName: input.actor.name,
    note: input.request.note
  });
  const launchApproval = await input.dependencies.hardenEnterpriseLaunchApproval(
    {
      ...input.request,
      note
    },
    input.actor,
    input.baseSnapshot
  );
  const workflow = await runAdoptionReadinessWorkflow({
    actor: input.actor,
    baseSnapshot: launchApproval.snapshot,
    note,
    request: input.request,
    dependencies: input.dependencies
  });
  const finalState = {
    ...await input.dependencies.loadState(),
    snapshot: workflow.snapshot
  };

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
