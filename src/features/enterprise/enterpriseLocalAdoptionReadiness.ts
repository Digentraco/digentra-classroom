import type {
  Assignment,
  EnterpriseProcurementReadinessPacket,
  EnterpriseSnapshot,
  EnterpriseTrustEvidencePacket,
  HardenEnterpriseAdoptionReadinessInput,
  HardenEnterpriseAdoptionReadinessResult,
  HardenEnterpriseLaunchApprovalResult,
  HardenEnterpriseLmsReadinessInput,
  HardenEnterpriseLmsReadinessResult,
  LaunchEvidencePacket,
  LmsIntegration,
  UpdateAssignmentDeliveryInput,
  UpdateCustomerSuccessMilestoneInput,
  UpdateTenantSecurityInput
} from "./types";

export interface RunLocalAdoptionReadinessHardeningInput {
  buildLaunchEvidence: () => LaunchEvidencePacket;
  buildProcurementReadiness: () => EnterpriseProcurementReadinessPacket;
  buildTrustEvidence: () => EnterpriseTrustEvidencePacket;
  getSnapshot: () => EnterpriseSnapshot;
  hardenLaunchApproval: (
    input: HardenEnterpriseAdoptionReadinessInput
  ) => Promise<HardenEnterpriseLaunchApprovalResult>;
  hardenLmsReadiness: (
    input: HardenEnterpriseLmsReadinessInput
  ) => Promise<HardenEnterpriseLmsReadinessResult>;
  input?: HardenEnterpriseAdoptionReadinessInput;
  isConflictError: (error: unknown) => boolean;
  prepareAssignments: (input: {
    assignmentsToPrepare: Assignment[];
    note: string;
  }) => EnterpriseSnapshot;
  updateAssignmentDelivery: (input: UpdateAssignmentDeliveryInput) => Promise<EnterpriseSnapshot>;
  updateCustomerSuccessMilestone: (
    input: UpdateCustomerSuccessMilestoneInput
  ) => Promise<EnterpriseSnapshot>;
  updateTenantSecurityPolicy: (input: UpdateTenantSecurityInput) => Promise<EnterpriseSnapshot>;
}

export function defaultLocalAdoptionReadinessNote(snapshot: EnterpriseSnapshot): string {
  return `Adoption readiness hardened by ${snapshot.user.name}.`;
}

export function localAdoptionReadinessMilestoneIds(
  input: Pick<HardenEnterpriseAdoptionReadinessInput, "completeTeacherEnablement">
): Set<string> {
  return new Set([
    "success_launch_gate",
    ...(input.completeTeacherEnablement === false ? [] : ["success_teacher_enablement"])
  ]);
}

export function selectLocalAdoptionAssignmentsToPublish(assignments: Assignment[]): Assignment[] {
  return assignments.filter(
    (assignment) =>
      assignment.deliveryStatus !== "delivered" &&
      assignment.deliveryStatus !== "closed" &&
      !assignment.studentVisible
  );
}

const LOCAL_ADOPTION_ASSIGNMENT_DUE_EXTENSION_MS = 7 * 24 * 60 * 60 * 1000;

function localAdoptionAssignmentDueAt(input: {
  assignment: Pick<Assignment, "dueAt">;
  currentTimeMs: number;
}): string {
  const dueAtMs = new Date(input.assignment.dueAt).getTime();

  if (Number.isFinite(dueAtMs) && dueAtMs >= input.currentTimeMs) {
    return input.assignment.dueAt;
  }

  return new Date(input.currentTimeMs + LOCAL_ADOPTION_ASSIGNMENT_DUE_EXTENSION_MS).toISOString();
}

export function selectLocalAdoptionAssignmentsToPrepare(
  assignments: Assignment[],
  currentTimeMs = Date.now()
): Assignment[] {
  return assignments.filter(
    (assignment) =>
      !assignment.resource ||
      assignment.approvalStatus !== "approved" ||
      localAdoptionAssignmentDueAt({ assignment, currentTimeMs }) !== assignment.dueAt
  );
}

export function selectLocalAdoptionLmsIntegration(input: {
  integrations: LmsIntegration[];
  lmsIntegrationId?: string;
}): LmsIntegration | undefined {
  return input.lmsIntegrationId
    ? input.integrations.find((integration) => integration.id === input.lmsIntegrationId)
    : input.integrations.find((integration) => integration.status === "connected");
}

export function shouldRunLocalAdoptionLmsHardening(input: {
  connectedLmsIntegration?: LmsIntegration;
  lmsIntegrationId?: string;
  syncAssignmentsToLms?: boolean;
}): boolean {
  return (
    input.syncAssignmentsToLms !== false &&
    Boolean(input.lmsIntegrationId || input.connectedLmsIntegration)
  );
}

export function buildLocalAdoptionLmsReadinessInput(input: {
  connectedLmsIntegration?: LmsIntegration;
  note: string;
  request: HardenEnterpriseAdoptionReadinessInput;
}): HardenEnterpriseLmsReadinessInput | undefined {
  if (
    !shouldRunLocalAdoptionLmsHardening({
      connectedLmsIntegration: input.connectedLmsIntegration,
      lmsIntegrationId: input.request.lmsIntegrationId,
      syncAssignmentsToLms: input.request.syncAssignmentsToLms
    })
  ) {
    return undefined;
  }

  const integrationId = input.request.lmsIntegrationId ?? input.connectedLmsIntegration?.id;

  if (!integrationId) {
    return undefined;
  }

  return {
    integrationId,
    note: input.note,
    retryFailedRuns: true,
    syncDeliveredAssignments: true,
    completeChecklist: true
  };
}

export async function runLocalAdoptionReadinessHardening({
  buildLaunchEvidence,
  buildProcurementReadiness,
  buildTrustEvidence,
  getSnapshot,
  hardenLaunchApproval,
  hardenLmsReadiness,
  input = {},
  isConflictError,
  prepareAssignments,
  updateAssignmentDelivery,
  updateCustomerSuccessMilestone,
  updateTenantSecurityPolicy
}: RunLocalAdoptionReadinessHardeningInput): Promise<HardenEnterpriseAdoptionReadinessResult> {
  const note = input.note?.trim() || defaultLocalAdoptionReadinessNote(getSnapshot());
  const launchApproval = await hardenLaunchApproval({
    ...input,
    note
  });
  const milestoneIds = localAdoptionReadinessMilestoneIds(input);
  const completedMilestoneIds: string[] = [];

  for (const milestone of getSnapshot().customerSuccessPlan.milestones) {
    if (!milestoneIds.has(milestone.id) || milestone.status === "completed") {
      continue;
    }

    await updateCustomerSuccessMilestone({
      id: milestone.id,
      status: "completed",
      note
    });
    completedMilestoneIds.push(milestone.id);
  }

  const publishedAssignmentIds: string[] = [];
  const skippedAssignmentIds: string[] = [];

  if (input.publishAssignments !== false) {
    if (!getSnapshot().securityPolicy.allowStudentSelfAccess) {
      await updateTenantSecurityPolicy({
        ...getSnapshot().securityPolicy,
        allowStudentSelfAccess: true
      });
    }

    const assignmentsToPublish = selectLocalAdoptionAssignmentsToPublish(getSnapshot().assignments);
    const assignmentsToPrepare = selectLocalAdoptionAssignmentsToPrepare(assignmentsToPublish);

    if (assignmentsToPrepare.length) {
      prepareAssignments({
        assignmentsToPrepare,
        note
      });
    }

    for (const assignment of assignmentsToPublish) {
      try {
        await updateAssignmentDelivery({
          assignmentId: assignment.id,
          action: "publish",
          note
        });
        publishedAssignmentIds.push(assignment.id);
      } catch (error) {
        if (isConflictError(error)) {
          skippedAssignmentIds.push(assignment.id);
          continue;
        }

        throw error;
      }
    }
  }

  const connectedLmsIntegration = selectLocalAdoptionLmsIntegration({
    integrations: getSnapshot().integrations,
    lmsIntegrationId: input.lmsIntegrationId
  });
  const lmsReadinessInput = buildLocalAdoptionLmsReadinessInput({
    connectedLmsIntegration,
    note,
    request: input
  });
  const lmsReadiness = lmsReadinessInput
    ? await hardenLmsReadiness(lmsReadinessInput)
    : undefined;

  return {
    snapshot: getSnapshot(),
    completedMilestoneIds,
    publishedAssignmentIds,
    skippedAssignmentIds,
    lmsReadiness,
    launchApproval,
    launchEvidence: buildLaunchEvidence(),
    procurementReadiness: buildProcurementReadiness(),
    trustEvidence: buildTrustEvidence()
  };
}
