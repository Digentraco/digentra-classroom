import {
  buildLocalEnterpriseIncidentQueueSummary,
  buildLocalIncidentRunbookSteps,
  buildLocalIncidentWorkOrder,
  localIncidentNotificationSeverity,
  localIncidentOwnerRole
} from "./enterpriseLocalIncidentOperations";
import {
  localEnterpriseIncidentSlaStatus,
  localIncidentDueAt,
  withEnterpriseSnapshotDefaults
} from "./enterpriseLocalSnapshotDefaults";
import {
  AdminNotification,
  AuditLogEntry,
  CreateEnterpriseIncidentInput,
  EnterpriseIncident,
  EnterpriseIncidentMutationResult,
  EnterpriseSnapshot
} from "./types";

export interface RunLocalEnterpriseIncidentCreationInput {
  input: CreateEnterpriseIncidentInput;
  snapshot: EnterpriseSnapshot;
  auditLog: AuditLogEntry[];
  now?: string;
  incidentId?: string;
  notificationId?: string;
  timelineId?: string;
  createAuditLogEntry: (
    action: AuditLogEntry["action"],
    entityType: AuditLogEntry["entityType"],
    entityId?: string,
    metadata?: AuditLogEntry["metadata"]
  ) => AuditLogEntry;
}

export interface RunLocalEnterpriseIncidentCreationResult extends EnterpriseIncidentMutationResult {
  auditLog: AuditLogEntry[];
}

export function runLocalEnterpriseIncidentCreation({
  input,
  snapshot,
  auditLog,
  now = new Date().toISOString(),
  incidentId = `local_incident_${Date.now()}`,
  notificationId = `local_notification_incident_${Date.now()}`,
  timelineId = `local_incident_timeline_${Date.now()}`,
  createAuditLogEntry
}: RunLocalEnterpriseIncidentCreationInput): RunLocalEnterpriseIncidentCreationResult {
  const ownerRole = input.ownerRole ?? localIncidentOwnerRole(input.category);
  const owner =
    input.ownerUserId === snapshot.user.id
      ? { id: snapshot.user.id, name: snapshot.user.name }
      : input.ownerUserId
        ? snapshot.teachers.find((teacher) => teacher.id === input.ownerUserId)
        : undefined;
  const notification: AdminNotification = {
    id: notificationId,
    tenantId: snapshot.tenant.id,
    category: "incident_response",
    severity: localIncidentNotificationSeverity(input.severity),
    status: "unread",
    title: `${input.severity.toUpperCase()} incident: ${input.title.trim()}`,
    message: input.note?.trim() || input.description.trim(),
    entityType: "enterprise_incident",
    createdAt: now
  };
  const incident: EnterpriseIncident = {
    id: incidentId,
    tenantId: snapshot.tenant.id,
    title: input.title.trim(),
    description: input.description.trim(),
    category: input.category,
    severity: input.severity,
    status: "open",
    impact: input.impact?.trim() || "Impact assessment pending.",
    ownerRole,
    ownerUserId: owner?.id,
    ownerName: owner?.name,
    sourceEntityType: input.sourceEntityType,
    sourceEntityId: input.sourceEntityId,
    notificationId: notification.id,
    dueAt: localIncidentDueAt(now, input.severity),
    runbookSteps: buildLocalIncidentRunbookSteps({ severity: input.severity, createdAt: now, ownerRole }),
    timeline: [
      {
        id: timelineId,
        type: "created",
        actorId: snapshot.user.id,
        actorName: snapshot.user.name,
        message: input.note?.trim() || "Incident opened from enterprise command center.",
        createdAt: now
      }
    ],
    createdAt: now,
    updatedAt: now
  };
  incident.slaStatus = localEnterpriseIncidentSlaStatus(incident);
  notification.entityId = incident.id;
  const workOrder = input.createWorkOrder === false
    ? undefined
    : buildLocalIncidentWorkOrder(snapshot, incident);
  const incidentWithWorkOrder = workOrder ? { ...incident, workOrderId: workOrder.id } : incident;
  const nextSnapshot = withEnterpriseSnapshotDefaults({
    ...snapshot,
    enterpriseIncidents: [incidentWithWorkOrder, ...snapshot.enterpriseIncidents],
    launchWorkOrders: workOrder ? [workOrder, ...snapshot.launchWorkOrders] : snapshot.launchWorkOrders,
    adminNotifications: [notification, ...snapshot.adminNotifications]
  });
  const nextAuditLog = [
    ...(workOrder
      ? [
          createAuditLogEntry("incident.work_order.created", "launch_work_order", workOrder.id, {
            incidentId: incident.id,
            severity: incident.severity,
            category: incident.category
          })
        ]
      : []),
    createAuditLogEntry("incident.created", "enterprise_incident", incident.id, {
      severity: incident.severity,
      category: incident.category,
      status: incident.status,
      notificationId: notification.id,
      workOrderId: workOrder?.id ?? null
    }),
    ...auditLog
  ];

  return {
    snapshot: nextSnapshot,
    auditLog: nextAuditLog,
    incident: incidentWithWorkOrder,
    queue: buildLocalEnterpriseIncidentQueueSummary(nextSnapshot),
    workOrder
  };
}
