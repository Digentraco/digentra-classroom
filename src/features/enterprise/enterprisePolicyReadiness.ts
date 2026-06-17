import type {
  EnterpriseSnapshot,
  LaunchWorkOrder,
  PolicyViolation,
  PolicyViolationWorkOrderResult,
  UpdateLaunchWorkOrderInput,
  UpdatePolicyViolationStatusInput
} from "./types";

export function defaultEnterprisePolicyReadinessNote(actorName: string): string {
  return `Policy remediation completed by ${actorName}; violations were reviewed and resolved for procurement evidence.`;
}

export function selectActivePolicyWorkOrders(
  workOrders: LaunchWorkOrder[]
): LaunchWorkOrder[] {
  return workOrders.filter(
    (workOrder) => workOrder.sourcePolicyViolationId && workOrder.status !== "completed"
  );
}

export function selectUnresolvedPolicyViolations(
  violations: PolicyViolation[]
): PolicyViolation[] {
  return violations.filter((violation) => violation.status !== "resolved");
}

export function buildPolicyReadinessWorkOrderCompletionInput(
  workOrder: LaunchWorkOrder,
  note: string
): UpdateLaunchWorkOrderInput {
  return {
    id: workOrder.id,
    status: "completed",
    note
  };
}

export function buildPolicyViolationResolutionInput(
  note: string
): UpdatePolicyViolationStatusInput {
  return {
    status: "resolved",
    resolutionNote: note
  };
}

export function policyReadinessCreatedWorkOrderIds(
  result: Pick<PolicyViolationWorkOrderResult, "workOrders">
): string[] {
  return result.workOrders.map((workOrder) => workOrder.id);
}

export function resolvedPolicyReadinessViolationIds(input: {
  directlyResolvedViolationIds: string[];
  snapshot: EnterpriseSnapshot;
  workOrders: LaunchWorkOrder[];
}): string[] {
  const candidateIds = new Set([
    ...input.workOrders
      .map((workOrder) => workOrder.sourcePolicyViolationId)
      .filter((id): id is string => Boolean(id)),
    ...input.directlyResolvedViolationIds
  ]);

  return [...candidateIds].filter((violationId) =>
    input.snapshot.policyViolations.some(
      (violation) => violation.id === violationId && violation.status === "resolved"
    )
  );
}

export function countOpenPolicyViolations(
  violations: PolicyViolation[]
): number {
  return selectUnresolvedPolicyViolations(violations).length;
}
