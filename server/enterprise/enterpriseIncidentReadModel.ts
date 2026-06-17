import type {
  EnterpriseIncident,
  EnterpriseIncidentQueueSummary,
  EnterpriseSnapshot
} from "../../src/features/enterprise/types";

export function incidentResolutionHours(severity: EnterpriseIncident["severity"]): number {
  if (severity === "sev1") {
    return 4;
  }

  if (severity === "sev2") {
    return 24;
  }

  if (severity === "sev3") {
    return 72;
  }

  return 168;
}

export function incidentDueAt(createdAt: string, severity: EnterpriseIncident["severity"]): string {
  const createdTime = new Date(createdAt).getTime();
  const baseTime = Number.isFinite(createdTime) ? createdTime : Date.now();
  return new Date(baseTime + incidentResolutionHours(severity) * 60 * 60 * 1000).toISOString();
}

export function enterpriseIncidentSlaStatus(
  incident: Pick<EnterpriseIncident, "status" | "dueAt">
): EnterpriseIncident["slaStatus"] {
  if (incident.status === "resolved") {
    return "resolved";
  }

  const dueTime = new Date(incident.dueAt).getTime();

  if (!Number.isFinite(dueTime)) {
    return "on_track";
  }

  const remainingMs = dueTime - Date.now();

  if (remainingMs < 0) {
    return "breached";
  }

  return remainingMs <= 6 * 60 * 60 * 1000 ? "due_soon" : "on_track";
}

export function buildEnterpriseIncidentQueueSummary(
  snapshot: EnterpriseSnapshot
): EnterpriseIncidentQueueSummary {
  const incidents = snapshot.enterpriseIncidents
    .map((incident) => ({
      ...incident,
      slaStatus: incident.slaStatus ?? enterpriseIncidentSlaStatus(incident)
    }))
    .sort((first, second) => new Date(second.createdAt).getTime() - new Date(first.createdAt).getTime());
  const active = incidents.filter((incident) => incident.status !== "resolved");

  return {
    tenantId: snapshot.tenant.id,
    generatedAt: new Date().toISOString(),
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
