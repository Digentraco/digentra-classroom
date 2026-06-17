import { describe, expect, it } from "vitest";
import {
  buildLocalEnterpriseIncidentQueueSummary,
  buildLocalIncidentRunbookSteps,
  buildLocalIncidentWorkOrder,
  localIncidentNotificationSeverity,
  localIncidentOwnerRole,
  localIncidentPriority
} from "./enterpriseLocalIncidentOperations";
import { enterpriseSnapshot } from "./mockEnterpriseData";
import type { EnterpriseIncident, EnterpriseSnapshot } from "./types";

function cloneEnterpriseSnapshot(): EnterpriseSnapshot {
  return JSON.parse(JSON.stringify(enterpriseSnapshot)) as EnterpriseSnapshot;
}

const activeIncident: EnterpriseIncident = {
  id: "incident_active_test",
  tenantId: "tenant_northview",
  title: "AI safety escalation",
  description: "High-risk content review queue requires intervention.",
  category: "ai_safety",
  severity: "sev1",
  status: "open",
  impact: "Teachers cannot publish affected resources.",
  ownerRole: "curriculum_lead",
  ownerUserId: "user_001",
  ownerName: "Mina Patel",
  notificationId: "notification_incident_active",
  dueAt: "2026-06-14T02:00:00.000Z",
  slaStatus: "breached",
  runbookSteps: [],
  timeline: [],
  createdAt: "2026-06-14T00:00:00.000Z"
};

const resolvedIncident: EnterpriseIncident = {
  ...activeIncident,
  id: "incident_resolved_test",
  title: "Resolved support queue delay",
  category: "availability",
  severity: "sev2",
  status: "resolved",
  ownerRole: "school_admin",
  dueAt: "2026-06-13T00:00:00.000Z",
  slaStatus: "resolved",
  createdAt: "2026-06-13T00:00:00.000Z",
  resolvedAt: "2026-06-13T12:00:00.000Z"
};

describe("enterprise local incident operations", () => {
  it("summarizes incident queues from a snapshot without touching local state", () => {
    const snapshot = {
      ...cloneEnterpriseSnapshot(),
      enterpriseIncidents: [resolvedIncident, activeIncident]
    };

    const queue = buildLocalEnterpriseIncidentQueueSummary(
      snapshot,
      "2026-06-15T00:00:00.000Z"
    );

    expect(queue).toEqual(
      expect.objectContaining({
        tenantId: snapshot.tenant.id,
        generatedAt: "2026-06-15T00:00:00.000Z",
        total: 2,
        active: 1,
        open: 1,
        resolved: 1,
        sev1: 1,
        sev2: 0,
        breached: 1
      })
    );
    expect(queue.incidents.map((incident) => incident.id)).toEqual([
      activeIncident.id,
      resolvedIncident.id
    ]);
  });

  it("builds incident runbooks and work orders with enterprise defaults", () => {
    const snapshot = cloneEnterpriseSnapshot();
    const runbook = buildLocalIncidentRunbookSteps({
      severity: "sev2",
      createdAt: "2026-06-14T00:00:00.000Z",
      ownerRole: "school_admin"
    });
    const workOrder = buildLocalIncidentWorkOrder(snapshot, activeIncident);

    expect(localIncidentOwnerRole("ai_safety")).toBe("curriculum_lead");
    expect(localIncidentOwnerRole("security")).toBe("school_admin");
    expect(localIncidentNotificationSeverity("sev2")).toBe("critical");
    expect(localIncidentNotificationSeverity("sev3")).toBe("warning");
    expect(localIncidentPriority("sev1")).toBe("urgent");
    expect(localIncidentPriority("sev2")).toBe("high");
    expect(localIncidentPriority("sev4")).toBe("normal");
    expect(runbook).toHaveLength(5);
    expect(runbook[0]).toEqual(
      expect.objectContaining({
        title: "Acknowledge and assign accountable owner",
        dueAt: "2026-06-14T02:00:00.000Z"
      })
    );
    expect(runbook[3]).toEqual(
      expect.objectContaining({
        title: "Remediate root cause and link evidence",
        dueAt: "2026-06-15T00:00:00.000Z"
      })
    );
    expect(workOrder).toEqual(
      expect.objectContaining({
        tenantId: snapshot.tenant.id,
        category: "incident_response",
        title: `Incident response: ${activeIncident.title}`,
        priority: "urgent",
        status: "open",
        dueAt: activeIncident.dueAt,
        sourceNotificationId: activeIncident.notificationId
      })
    );
  });
});
