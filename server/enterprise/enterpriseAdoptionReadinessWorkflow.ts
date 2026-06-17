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
    actor: Actor
  ) => Promise<HardenEnterpriseLmsReadinessResult>;
  isConflictError: (error: unknown) => boolean;
  loadState: () => Promise<EnterpriseStateFile>;
  updateAssignmentDelivery: (
    input: UpdateAssignmentDeliveryInput,
    actor: Actor
  ) => Promise<unknown>;
  updateCustomerSuccessMilestone: (
    input: UpdateCustomerSuccessMilestoneInput,
    actor: Actor
  ) => Promise<unknown>;
  updateState: (
    mutator: (state: EnterpriseStateFile) => EnterpriseStateFile
  ) => Promise<EnterpriseStateFile>;
  updateTenantSecurityPolicy: (
    input: UpdateTenantSecurityInput,
    actor: Actor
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
    actor: Actor
  ) => Promise<HardenEnterpriseLaunchApprovalResult>;
}

export async function completeAdoptionReadinessMilestones<Actor extends AdoptionReadinessWorkflowActor>(
  input: {
    actor: Actor;
    note: string;
    request: HardenEnterpriseAdoptionReadinessInput;
    dependencies: Pick<
      AdoptionReadinessWorkflowDependencies<Actor>,
      "loadState" | "updateCustomerSuccessMilestone"
    >;
  }
): Promise<string[]> {
  const milestoneIds = adoptionReadinessMilestoneIds(input.request);
  const currentState = await input.dependencies.loadState();
  const completedMilestoneIds: string[] = [];

  for (const milestone of currentState.snapshot.customerSuccessPlan.milestones) {
    if (!milestoneIds.has(milestone.id) || milestone.status === "completed") {
      continue;
    }

    await input.dependencies.updateCustomerSuccessMilestone(
      {
        id: milestone.id,
        status: "completed",
        note: input.note
      },
      input.actor
    );
    completedMilestoneIds.push(milestone.id);
  }

  return completedMilestoneIds;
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
  }
): Promise<{
  publishedAssignmentIds: string[];
  skippedAssignmentIds: string[];
}> {
  const publishedAssignmentIds: string[] = [];
  const skippedAssignmentIds: string[] = [];

  if (input.request.publishAssignments === false) {
    return {
      publishedAssignmentIds,
      skippedAssignmentIds
    };
  }

  let currentState = await input.dependencies.loadState();

  if (!currentState.snapshot.securityPolicy.allowStudentSelfAccess) {
    await input.dependencies.updateTenantSecurityPolicy(
      {
        ...currentState.snapshot.securityPolicy,
        allowStudentSelfAccess: true
      },
      input.actor
    );
    currentState = await input.dependencies.loadState();
  }

  const assignmentsToPublish = adoptionAssignmentsToPublish(currentState.snapshot.assignments);
  const assignmentsToPrepare = adoptionAssignmentsToPrepare(assignmentsToPublish);

  if (assignmentsToPrepare.length) {
    const now = new Date().toISOString();
    const assignmentPreparationAuditPayloads = adoptionAssignmentPreparationAuditPayloads({
      assignments: assignmentsToPrepare,
      note: input.note
    });

    await input.dependencies.updateState((stateToUpdate) => {
      const preparation = applyAdoptionAssignmentPreparation({
        assignmentIds: assignmentsToPrepare.map((assignment) => assignment.id),
        now,
        snapshot: stateToUpdate.snapshot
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
  }

  for (const assignment of assignmentsToPublish) {
    try {
      await input.dependencies.updateAssignmentDelivery(
        {
          assignmentId: assignment.id,
          action: "publish",
          note: input.note
        },
        input.actor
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
    skippedAssignmentIds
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
  }
): Promise<HardenEnterpriseLmsReadinessResult | undefined> {
  const currentState = await input.dependencies.loadState();
  const connectedLmsIntegration = adoptionLmsIntegration({
    integrations: currentState.snapshot.integrations,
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
    input.actor
  );
}

export async function runAdoptionReadinessWorkflow<Actor extends AdoptionReadinessWorkflowActor>(
  input: {
    actor: Actor;
    note: string;
    request: HardenEnterpriseAdoptionReadinessInput;
    dependencies: AdoptionReadinessWorkflowDependencies<Actor>;
  }
): Promise<AdoptionReadinessWorkflowResult> {
  const completedMilestoneIds = await completeAdoptionReadinessMilestones(input);
  const {
    publishedAssignmentIds,
    skippedAssignmentIds
  } = await publishAdoptionReadinessAssignments(input);
  const lmsReadiness = await hardenAdoptionReadinessLms(input);

  return {
    completedMilestoneIds,
    publishedAssignmentIds,
    skippedAssignmentIds,
    lmsReadiness
  };
}

export async function runEnterpriseAdoptionReadinessHardeningWorkflow<
  Actor extends AdoptionReadinessWorkflowActor
>(input: {
  actor: Actor;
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
    input.actor
  );
  const workflow = await runAdoptionReadinessWorkflow({
    actor: input.actor,
    note,
    request: input.request,
    dependencies: input.dependencies
  });
  const finalState = await input.dependencies.loadState();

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
