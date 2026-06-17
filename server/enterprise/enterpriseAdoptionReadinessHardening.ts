import type {
  Assignment,
  EnterpriseSnapshot,
  HardenEnterpriseAdoptionReadinessInput,
  LmsIntegration
} from "../../src/features/enterprise/types";
import { computeAssignmentDeliveryReadiness } from "./enterpriseAssignmentDelivery";
import { buildAdoptionAssignmentResource } from "./enterpriseAdoptionAssignmentResource";

export interface AdoptionAssignmentPreparationAuditPayload {
  assignmentId: string;
  metadata: Record<string, string>;
}

export interface AdoptionAssignmentPreparationApplication {
  preparedAssignmentIds: string[];
  snapshot: EnterpriseSnapshot;
}

export function adoptionReadinessNote(input: {
  actorName: string;
  note?: string;
}): string {
  return input.note?.trim() || `Adoption readiness hardened by ${input.actorName}.`;
}

export function adoptionReadinessMilestoneIds(
  input: Pick<HardenEnterpriseAdoptionReadinessInput, "completeTeacherEnablement">
): Set<string> {
  return new Set([
    "success_launch_gate",
    ...(input.completeTeacherEnablement === false ? [] : ["success_teacher_enablement"])
  ]);
}

export function adoptionAssignmentsToPublish(assignments: Assignment[]): Assignment[] {
  return assignments.filter(
    (assignment) =>
      assignment.deliveryStatus !== "delivered" &&
      assignment.deliveryStatus !== "closed" &&
      !assignment.studentVisible
  );
}

export function adoptionAssignmentsToPrepare(assignments: Assignment[]): Assignment[] {
  return assignments.filter((assignment) => !assignment.resource || assignment.approvalStatus !== "approved");
}

export function prepareAdoptionAssignment(input: {
  assignment: Assignment;
  now: string;
  snapshot: EnterpriseSnapshot;
}): Assignment {
  const nextAssignment: Assignment = {
    ...input.assignment,
    resource:
      input.assignment.resource ??
      buildAdoptionAssignmentResource(input.snapshot, input.assignment, input.now),
    approvalStatus: "approved",
    deliveryStatus:
      input.assignment.deliveryStatus === "not_ready" ? "ready" : input.assignment.deliveryStatus
  };
  const deliveryReadiness = computeAssignmentDeliveryReadiness(input.snapshot, nextAssignment);

  return {
    ...nextAssignment,
    deliveryReadiness,
    deliveryStatus: deliveryReadiness.status === "not_ready" ? "ready" : deliveryReadiness.status,
    studentVisible: deliveryReadiness.studentVisible
  };
}

export function applyAdoptionAssignmentPreparation(input: {
  assignmentIds: Iterable<string>;
  now: string;
  snapshot: EnterpriseSnapshot;
}): AdoptionAssignmentPreparationApplication {
  const prepareIds = new Set(input.assignmentIds);
  const preparedAssignmentIds: string[] = [];
  const assignments = input.snapshot.assignments.map((assignment) => {
    if (!prepareIds.has(assignment.id)) {
      return assignment;
    }

    preparedAssignmentIds.push(assignment.id);

    return prepareAdoptionAssignment({
      assignment,
      now: input.now,
      snapshot: input.snapshot
    });
  });

  return {
    preparedAssignmentIds,
    snapshot: {
      ...input.snapshot,
      assignments
    }
  };
}

export function adoptionAssignmentPreparationAuditPayloads(input: {
  assignments: Assignment[];
  note: string;
}): AdoptionAssignmentPreparationAuditPayload[] {
  return input.assignments.map((assignment) => ({
    assignmentId: assignment.id,
    metadata: {
      approvalStatus: "approved",
      resourceId: assignment.resource?.id ?? `${assignment.id}_adoption_resource`,
      note: input.note
    }
  }));
}

export function adoptionLmsIntegration(input: {
  integrations: LmsIntegration[];
  lmsIntegrationId?: string;
}): LmsIntegration | undefined {
  return input.lmsIntegrationId
    ? input.integrations.find((integration) => integration.id === input.lmsIntegrationId)
    : input.integrations.find((integration) => integration.status === "connected");
}

export function shouldHardenAdoptionLms(input: {
  connectedLmsIntegration?: LmsIntegration;
  lmsIntegrationId?: string;
  syncAssignmentsToLms?: boolean;
}): boolean {
  return (
    input.syncAssignmentsToLms !== false &&
    Boolean(input.lmsIntegrationId || input.connectedLmsIntegration)
  );
}
