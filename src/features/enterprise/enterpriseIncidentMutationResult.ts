import type {
  EnterpriseIncidentMutationResult,
  EnterpriseSnapshot,
  LaunchWorkOrder
} from "./types";

type EnterpriseIncidentMutationWireResult = Omit<EnterpriseIncidentMutationResult, "snapshot"> &
  Partial<Pick<EnterpriseIncidentMutationResult, "snapshot">>;

function isEnterpriseSnapshot(value: unknown): value is EnterpriseSnapshot {
  return (
    typeof value === "object" &&
    value !== null &&
    Array.isArray((value as EnterpriseSnapshot).enterpriseIncidents) &&
    Array.isArray((value as EnterpriseSnapshot).launchWorkOrders) &&
    typeof (value as EnterpriseSnapshot).user === "object" &&
    (value as EnterpriseSnapshot).user !== null
  );
}

function mergeLaunchWorkOrder(
  workOrders: LaunchWorkOrder[],
  workOrder: LaunchWorkOrder | undefined
): LaunchWorkOrder[] {
  if (!workOrder) {
    return workOrders;
  }

  const existingIndex = workOrders.findIndex((candidate) => candidate.id === workOrder.id);

  if (existingIndex === -1) {
    return [workOrder, ...workOrders];
  }

  return workOrders.map((candidate) => (candidate.id === workOrder.id ? workOrder : candidate));
}

export function hydrateEnterpriseIncidentMutationResult(
  previousSnapshot: EnterpriseSnapshot,
  result: EnterpriseIncidentMutationWireResult
): EnterpriseIncidentMutationResult {
  if (isEnterpriseSnapshot(result.snapshot)) {
    return result as EnterpriseIncidentMutationResult;
  }

  const existingIncidentIndex = previousSnapshot.enterpriseIncidents.findIndex(
    (candidate) => candidate.id === result.incident.id
  );
  const enterpriseIncidents =
    existingIncidentIndex === -1
      ? [result.incident, ...previousSnapshot.enterpriseIncidents]
      : previousSnapshot.enterpriseIncidents.map((candidate) =>
          candidate.id === result.incident.id ? result.incident : candidate
        );

  return {
    ...result,
    snapshot: {
      ...previousSnapshot,
      enterpriseIncidents,
      launchWorkOrders: mergeLaunchWorkOrder(previousSnapshot.launchWorkOrders, result.workOrder)
    }
  };
}
