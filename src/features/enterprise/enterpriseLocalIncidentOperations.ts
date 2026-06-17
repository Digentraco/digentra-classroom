import {
  localEnterpriseIncidentSlaStatus,
  localIncidentDueAt,
  localIncidentResolutionHours
} from "./enterpriseLocalSnapshotDefaults";
import type {
  AdminNotification,
  EnterpriseIncident,
  EnterpriseIncidentQueueSummary,
  EnterpriseRole,
  EnterpriseSnapshot,
  LaunchWorkOrder
} from "./types";

export function buildLocalEnterpriseIncidentQueueSummary(
  snapshot: EnterpriseSnapshot,
  generatedAt = new Date().toISOString()
): EnterpriseIncidentQueueSummary {
  const incidents = snapshot.enterpriseIncidents
    .map((incident) => ({
      ...incident,
      slaStatus: incident.slaStatus ?? localEnterpriseIncidentSlaStatus(incident)
    }))
    .sort((first, second) => new Date(second.createdAt).getTime() - new Date(first.createdAt).getTime());
  const active = incidents.filter((incident) => incident.status !== "resolved");

  return {
    tenantId: snapshot.tenant.id,
    generatedAt,
    total: incidents.length,
    active: active.length,
    open: incidents.filter((incident) => incident.status === "open").length,
    triaging: incidents.filter((incident) => incident.status === "triaging").length,
    mitigating: incidents.filter((incident) => incident.status === "mitigating").length,
    postmortemRequired: incidents.filter((incident) => incident.status === "postmortem_required").length,
    resolved: incidents.filter((incident) => incident.status === "resolved").length,
    sev1: active.filter((incident) => incident.severity === "sev1").length,
    sev2: active.filter((incident) => incident.severity === "sev2").length,
    dueSoon: active.filter((incident) => incident.slaStatus === "due_soon").length,
    breached: active.filter((incident) => incident.slaStatus === "breached").length,
    incidents: incidents.slice(0, 25)
  };
}

export function localIncidentPriority(severity: EnterpriseIncident["severity"]): LaunchWorkOrder["priority"] {
  return severity === "sev1" ? "urgent" : severity === "sev2" ? "high" : "normal";
}

export function localIncidentNotificationSeverity(
  severity: EnterpriseIncident["severity"]
): AdminNotification["severity"] {
  return severity === "sev1" || severity === "sev2" ? "critical" : "warning";
}

export function localIncidentOwnerRole(category: EnterpriseIncident["category"]): EnterpriseRole {
  return category === "ai_safety" || category === "content_delivery"
    ? "curriculum_lead"
    : "school_admin";
}

export function buildLocalIncidentRunbookSteps(input: {
  severity: EnterpriseIncident["severity"];
  createdAt: string;
  ownerRole: EnterpriseRole;
}): EnterpriseIncident["runbookSteps"] {
  const createdTime = new Date(input.createdAt).getTime();
  const baseTime = Number.isFinite(createdTime) ? createdTime : Date.now();
  const stepDueAt = (hours: number) => new Date(baseTime + hours * 60 * 60 * 1000).toISOString();
  const acknowledgementHours = input.severity === "sev1" ? 0.5 : input.severity === "sev2" ? 2 : 8;
  const containmentHours = input.severity === "sev1" ? 2 : input.severity === "sev2" ? 8 : 24;

  return [
    {
      id: `local_incident_step_ack_${Date.now()}`,
      title: "Acknowledge and assign accountable owner",
      ownerRole: input.ownerRole,
      status: "pending",
      dueAt: stepDueAt(acknowledgementHours)
    },
    {
      id: `local_incident_step_contain_${Date.now()}`,
      title: "Contain impact and document affected users",
      ownerRole: input.ownerRole,
      status: "pending",
      dueAt: stepDueAt(containmentHours)
    },
    {
      id: `local_incident_step_notify_${Date.now()}`,
      title: "Notify internal stakeholders and customer owner",
      ownerRole: "school_admin",
      status: "pending",
      dueAt: stepDueAt(Math.max(containmentHours, 12))
    },
    {
      id: `local_incident_step_remediate_${Date.now()}`,
      title: "Remediate root cause and link evidence",
      ownerRole: input.ownerRole,
      status: "pending",
      dueAt: localIncidentDueAt(input.createdAt, input.severity)
    },
    {
      id: `local_incident_step_postmortem_${Date.now()}`,
      title: "Complete postmortem and prevention actions",
      ownerRole: "school_admin",
      status: "pending",
      dueAt: stepDueAt(localIncidentResolutionHours(input.severity) + 48)
    }
  ];
}

export function buildLocalIncidentWorkOrder(
  snapshot: EnterpriseSnapshot,
  incident: EnterpriseIncident
): LaunchWorkOrder {
  const unit =
    snapshot.organizationUnits.find((item) => item.type === "district") ??
    snapshot.organizationUnits[0];

  return {
    id: `local_launch_work_order_incident_${Date.now()}`,
    tenantId: snapshot.tenant.id,
    organizationUnitId: unit?.id ?? snapshot.tenant.id,
    organizationUnitName: unit?.name ?? snapshot.tenant.name,
    category: "incident_response",
    title: `Incident response: ${incident.title}`,
    description: `${incident.description} Impact: ${incident.impact}`,
    priority: localIncidentPriority(incident.severity),
    status: "open",
    ownerUserId: incident.ownerUserId,
    ownerName: incident.ownerName,
    dueAt: incident.dueAt,
    sourceNotificationId: incident.notificationId,
    assignmentHistory: [],
    escalationLevel: 0,
    escalationHistory: [],
    slaStatus: "on_track",
    slaEvents: [],
    createdAt: incident.createdAt,
    updatedAt: incident.createdAt
  };
}
