import { EnterpriseApiError } from "./enterpriseApiErrors";
import { buildLocalEnterpriseIncidentQueueSummary } from "./enterpriseLocalIncidentOperations";
import {
  localEnterpriseIncidentSlaStatus,
  localIncidentDueAt,
  withEnterpriseSnapshotDefaults
} from "./enterpriseLocalSnapshotDefaults";
import {
  AuditLogEntry,
  EnterpriseIncident,
  EnterpriseIncidentMutationResult,
  EnterpriseSnapshot,
  UpdateEnterpriseIncidentInput
} from "./types";

export interface RunLocalEnterpriseIncidentUpdateInput {
  input: UpdateEnterpriseIncidentInput;
  snapshot: EnterpriseSnapshot;
  auditLog: AuditLogEntry[];
  now?: string;
  timelineId?: string;
  createAuditLogEntry: (
    action: AuditLogEntry["action"],
    entityType: AuditLogEntry["entityType"],
    entityId?: string,
    metadata?: AuditLogEntry["metadata"]
  ) => AuditLogEntry;
}

export interface RunLocalEnterpriseIncidentUpdateResult extends EnterpriseIncidentMutationResult {
  auditLog: AuditLogEntry[];
}

export function runLocalEnterpriseIncidentUpdate({
  input,
  snapshot,
  auditLog,
  now = new Date().toISOString(),
  timelineId = `local_incident_timeline_${Date.now()}`,
  createAuditLogEntry
}: RunLocalEnterpriseIncidentUpdateInput): RunLocalEnterpriseIncidentUpdateResult {
  const hasRunbookStepId = Boolean(input.runbookStepId);
  const hasRunbookStepStatus = Boolean(input.runbookStepStatus);
  const hasIncidentChange = Boolean(
    input.status ||
      input.severity ||
      input.ownerUserId ||
      input.ownerName?.trim() ||
      (hasRunbookStepId && hasRunbookStepStatus)
  );

  if (hasRunbookStepId !== hasRunbookStepStatus) {
    throw new EnterpriseApiError("Enterprise incident runbook updates require both step id and status.");
  }

  if (!hasIncidentChange) {
    throw new EnterpriseApiError("Enterprise incident updates require at least one incident change.");
  }

  const incident = snapshot.enterpriseIncidents.find((item) => item.id === input.id);

  if (!incident) {
    throw new EnterpriseApiError("Enterprise incident was not found.");
  }

  const owner =
    input.ownerUserId === snapshot.user.id
      ? { id: snapshot.user.id, name: snapshot.user.name }
      : input.ownerUserId
        ? snapshot.teachers.find((teacher) => teacher.id === input.ownerUserId)
        : undefined;
  const nextStatus = input.status ?? incident.status;
  const nextSeverity = input.severity ?? incident.severity;
  const runbookStepUpdated = Boolean(input.runbookStepId && input.runbookStepStatus);
  const nextIncident: EnterpriseIncident = {
    ...incident,
    status: nextStatus,
    severity: nextSeverity,
    ownerUserId: owner?.id ?? incident.ownerUserId,
    ownerName: input.ownerName?.trim() || owner?.name || incident.ownerName,
    dueAt: input.severity ? localIncidentDueAt(incident.createdAt, nextSeverity) : incident.dueAt,
    runbookSteps: incident.runbookSteps.map((step) =>
      step.id === input.runbookStepId && input.runbookStepStatus
        ? {
            ...step,
            status: input.runbookStepStatus,
            evidence: input.evidence?.trim() || step.evidence,
            completedAt: input.runbookStepStatus === "completed" ? now : step.completedAt
          }
        : step
    ),
    timeline: [
      ...(input.status && input.status !== incident.status
        ? [
            {
              id: timelineId,
              type: "status_changed" as const,
              actorId: snapshot.user.id,
              actorName: snapshot.user.name,
              message: input.note?.trim() || `Status changed to ${input.status.replace(/_/g, " ")}.`,
              createdAt: now
            }
          ]
        : []),
      ...(runbookStepUpdated
        ? [
            {
              id: timelineId,
              type: "runbook_updated" as const,
              actorId: snapshot.user.id,
              actorName: snapshot.user.name,
              message: input.note?.trim() || "Incident runbook step was updated.",
              createdAt: now
            }
          ]
        : []),
      ...incident.timeline
    ],
    acknowledgedAt: nextStatus === "triaging" && !incident.acknowledgedAt ? now : incident.acknowledgedAt,
    mitigatedAt: nextStatus === "mitigating" && !incident.mitigatedAt ? now : incident.mitigatedAt,
    resolvedAt: nextStatus === "resolved" && !incident.resolvedAt ? now : incident.resolvedAt,
    updatedAt: now
  };
  nextIncident.slaStatus = localEnterpriseIncidentSlaStatus(nextIncident);
  nextIncident.slaBreachedAt =
    nextIncident.slaStatus === "breached" ? nextIncident.slaBreachedAt ?? now : nextIncident.slaBreachedAt;

  const nextSnapshot = withEnterpriseSnapshotDefaults({
    ...snapshot,
    enterpriseIncidents: snapshot.enterpriseIncidents.map((item) =>
      item.id === input.id ? nextIncident : item
    ),
    launchWorkOrders:
      nextStatus === "resolved" && incident.workOrderId
        ? snapshot.launchWorkOrders.map((workOrder) =>
            workOrder.id === incident.workOrderId
              ? { ...workOrder, status: "completed", completedAt: now, updatedAt: now }
              : workOrder
          )
        : snapshot.launchWorkOrders
  });
  const nextAuditLog = [
    ...(runbookStepUpdated
      ? [
          createAuditLogEntry("incident.runbook_step.updated", "enterprise_incident", input.id, {
            runbookStepId: input.runbookStepId ?? null,
            runbookStepStatus: input.runbookStepStatus ?? null,
            evidenceAttached: Boolean(input.evidence?.trim())
          })
        ]
      : []),
    createAuditLogEntry("incident.updated", "enterprise_incident", input.id, {
      status: nextIncident.status,
      severity: nextIncident.severity,
      slaStatus: nextIncident.slaStatus ?? null,
      ownerUserId: nextIncident.ownerUserId ?? null
    }),
    ...auditLog
  ];

  return {
    snapshot: nextSnapshot,
    auditLog: nextAuditLog,
    incident: nextIncident,
    queue: buildLocalEnterpriseIncidentQueueSummary(nextSnapshot),
    workOrder: nextIncident.workOrderId
      ? nextSnapshot.launchWorkOrders.find((workOrder) => workOrder.id === nextIncident.workOrderId)
      : undefined
  };
}
