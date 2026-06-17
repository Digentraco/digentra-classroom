import { describe, expect, it } from "vitest";
import { runLocalEnterpriseIncidentCreation } from "./enterpriseLocalIncidentCreation";
import { enterpriseSnapshot } from "./mockEnterpriseData";
import {
  AuditLogEntry,
  EnterpriseSnapshot
} from "./types";

const now = "2026-06-16T19:00:00.000Z";

function snapshot(): EnterpriseSnapshot {
  return structuredClone(enterpriseSnapshot);
}

function auditEntry(
  action: AuditLogEntry["action"],
  entityType: AuditLogEntry["entityType"],
  entityId?: string,
  metadata?: AuditLogEntry["metadata"]
): AuditLogEntry {
  return {
    id: `audit_${action}_${entityId ?? "none"}`,
    tenantId: enterpriseSnapshot.tenant.id,
    actorId: enterpriseSnapshot.user.id,
    actorName: enterpriseSnapshot.user.name,
    actorRoles: enterpriseSnapshot.user.roles,
    action,
    entityType,
    entityId,
    createdAt: now,
    metadata
  };
}

describe("enterprise local incident creation", () => {
  it("creates incidents with notification, work order, runbook, queue, and audit evidence", () => {
    const result = runLocalEnterpriseIncidentCreation({
      input: {
        title: "AI safety review backlog",
        description: "High-risk generated resources need curriculum lead review.",
        category: "ai_safety",
        severity: "sev1",
        impact: "Teachers cannot publish affected resources.",
        ownerUserId: enterpriseSnapshot.user.id,
        note: "Command center opened incident bridge."
      },
      snapshot: snapshot(),
      auditLog: [],
      now,
      incidentId: "incident_created_001",
      notificationId: "notification_incident_created_001",
      timelineId: "timeline_incident_created_001",
      createAuditLogEntry: auditEntry
    });
    const notification = result.snapshot.adminNotifications[0];

    expect(result.incident).toMatchObject({
      id: "incident_created_001",
      tenantId: enterpriseSnapshot.tenant.id,
      title: "AI safety review backlog",
      category: "ai_safety",
      severity: "sev1",
      status: "open",
      impact: "Teachers cannot publish affected resources.",
      ownerRole: "curriculum_lead",
      ownerUserId: enterpriseSnapshot.user.id,
      ownerName: enterpriseSnapshot.user.name,
      notificationId: "notification_incident_created_001",
      dueAt: "2026-06-16T23:00:00.000Z",
      createdAt: now,
      updatedAt: now
    });
    expect(result.incident.runbookSteps).toHaveLength(5);
    expect(result.incident.timeline[0]).toMatchObject({
      id: "timeline_incident_created_001",
      type: "created",
      actorId: enterpriseSnapshot.user.id,
      actorName: enterpriseSnapshot.user.name,
      message: "Command center opened incident bridge.",
      createdAt: now
    });
    expect(notification).toMatchObject({
      id: "notification_incident_created_001",
      category: "incident_response",
      severity: "critical",
      status: "unread",
      title: "SEV1 incident: AI safety review backlog",
      message: "Command center opened incident bridge.",
      entityType: "enterprise_incident",
      entityId: "incident_created_001",
      createdAt: now
    });
    expect(result.workOrder).toMatchObject({
      tenantId: enterpriseSnapshot.tenant.id,
      category: "incident_response",
      title: "Incident response: AI safety review backlog",
      priority: "urgent",
      status: "open",
      sourceNotificationId: "notification_incident_created_001"
    });
    expect(result.snapshot.enterpriseIncidents[0]).toMatchObject({
      id: result.incident.id,
      workOrderId: result.workOrder?.id
    });
    expect(result.snapshot.launchWorkOrders[0]).toMatchObject({
      id: result.workOrder?.id,
      sourceNotificationId: "notification_incident_created_001"
    });
    expect(result.queue.open).toBe(1);
    expect(result.auditLog.map((entry) => entry.action).slice(0, 2)).toEqual([
      "incident.work_order.created",
      "incident.created"
    ]);
    expect(result.auditLog[1]).toMatchObject({
      entityType: "enterprise_incident",
      entityId: "incident_created_001",
      metadata: {
        severity: "sev1",
        category: "ai_safety",
        status: "open",
        notificationId: "notification_incident_created_001",
        workOrderId: result.workOrder?.id
      }
    });
  });

  it("creates incidents without work orders when explicitly disabled", () => {
    const result = runLocalEnterpriseIncidentCreation({
      input: {
        title: "Billing owner follow-up",
        description: "District billing owner needs updated renewal contact.",
        category: "billing",
        severity: "sev4",
        createWorkOrder: false
      },
      snapshot: snapshot(),
      auditLog: [],
      now,
      incidentId: "incident_no_work_order",
      notificationId: "notification_no_work_order",
      timelineId: "timeline_no_work_order",
      createAuditLogEntry: auditEntry
    });

    expect(result.workOrder).toBeUndefined();
    expect(result.incident).toMatchObject({
      id: "incident_no_work_order",
      ownerRole: "school_admin",
      impact: "Impact assessment pending.",
      dueAt: "2026-06-23T19:00:00.000Z"
    });
    expect(result.snapshot.launchWorkOrders).toHaveLength(enterpriseSnapshot.launchWorkOrders.length);
    expect(result.snapshot.launchWorkOrders.map((workOrder) => workOrder.id)).toEqual(
      enterpriseSnapshot.launchWorkOrders.map((workOrder) => workOrder.id)
    );
    expect(result.auditLog.map((entry) => entry.action).slice(0, 1)).toEqual([
      "incident.created"
    ]);
    expect(result.auditLog[0]).toMatchObject({
      metadata: {
        workOrderId: null
      }
    });
  });
});
