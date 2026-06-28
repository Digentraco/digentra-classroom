import type {
  EnterpriseIncident,
  EnterpriseIncidentCategory,
  EnterpriseIncidentMutationResult,
  EnterpriseIncidentSeverity,
  EnterpriseIncidentStatus,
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

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

const incidentCategories = new Set<EnterpriseIncidentCategory>([
  "availability",
  "security",
  "identity",
  "data_governance",
  "ai_safety",
  "content_delivery",
  "lms_sync",
  "policy",
  "billing"
]);

const incidentSeverities = new Set<EnterpriseIncidentSeverity>(["sev1", "sev2", "sev3", "sev4"]);

const incidentStatuses = new Set<EnterpriseIncidentStatus>([
  "open",
  "triaging",
  "mitigating",
  "resolved",
  "postmortem_required"
]);

function assertIncidentWireResult(
  previousSnapshot: EnterpriseSnapshot,
  result: EnterpriseIncidentMutationWireResult
): asserts result is EnterpriseIncidentMutationWireResult & {
  incident: EnterpriseIncident;
  queue: EnterpriseIncidentMutationResult["queue"];
  workOrder?: LaunchWorkOrder;
} {
  if (
    !isRecord(result.incident) ||
    !isNonEmptyString(result.incident.id) ||
    result.incident.tenantId !== previousSnapshot.tenant.id ||
    !isNonEmptyString(result.incident.title) ||
    !isNonEmptyString(result.incident.description) ||
    !isNonEmptyString(result.incident.dueAt) ||
    !isNonEmptyString(result.incident.createdAt) ||
    !incidentCategories.has(result.incident.category as EnterpriseIncidentCategory) ||
    !incidentSeverities.has(result.incident.severity as EnterpriseIncidentSeverity) ||
    !incidentStatuses.has(result.incident.status as EnterpriseIncidentStatus) ||
    !Array.isArray(result.incident.runbookSteps) ||
    !Array.isArray(result.incident.timeline)
  ) {
    throw new Error("Enterprise incident mutation result is malformed.");
  }

  if (
    !isRecord(result.queue) ||
    result.queue.tenantId !== previousSnapshot.tenant.id ||
    !Array.isArray(result.queue.incidents)
  ) {
    throw new Error("Enterprise incident queue result is malformed.");
  }

  if (
    result.workOrder !== undefined &&
    (!isRecord(result.workOrder) ||
      !isNonEmptyString(result.workOrder.id) ||
      result.workOrder.tenantId !== previousSnapshot.tenant.id)
  ) {
    throw new Error("Enterprise incident work-order result is malformed.");
  }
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

  assertIncidentWireResult(previousSnapshot, result);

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
