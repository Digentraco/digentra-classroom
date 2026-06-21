import { describe, expect, it } from "vitest";
import { EnterpriseApiError } from "./enterpriseApiErrors";
import { enterpriseSnapshot } from "./mockEnterpriseData";
import { runLocalEnterpriseIncidentUpdate } from "./enterpriseLocalIncidentUpdates";
import {
  AuditLogEntry,
  EnterpriseIncident,
  EnterpriseSnapshot,
  LaunchWorkOrder
} from "./types";

const now = "2026-06-16T13:00:00.000Z";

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

function incidentFixture(): EnterpriseIncident {
  return {
    id: "incident_test_001",
    tenantId: enterpriseSnapshot.tenant.id,
    title: "SSO launch outage",
    description: "District SSO launch is blocked for one school.",
    category: "identity",
    severity: "sev2",
    status: "open",
    impact: "Teachers cannot sign in through district SSO.",
    ownerRole: "school_admin",
    ownerUserId: "teacher_001",
    ownerName: "Nora Chen",
    workOrderId: "work_order_incident_001",
    dueAt: "2026-06-15T12:00:00.000Z",
    runbookSteps: [
      {
        id: "incident_step_ack",
        title: "Acknowledge and assign accountable owner",
        ownerRole: "school_admin",
        status: "pending",
        dueAt: "2026-06-14T14:00:00.000Z"
      }
    ],
    timeline: [
      {
        id: "timeline_created",
        type: "created",
        actorId: enterpriseSnapshot.user.id,
        actorName: enterpriseSnapshot.user.name,
        message: "Incident opened.",
        createdAt: "2026-06-14T12:00:00.000Z"
      }
    ],
    createdAt: "2026-06-14T12:00:00.000Z"
  };
}

function workOrderFixture(): LaunchWorkOrder {
  return {
    id: "work_order_incident_001",
    tenantId: enterpriseSnapshot.tenant.id,
    organizationUnitId: "org_district_northview",
    organizationUnitName: "Northview District",
    category: "incident_response",
    title: "Incident response: SSO launch outage",
    description: "Resolve district SSO outage.",
    priority: "high",
    status: "open",
    dueAt: "2026-06-15T12:00:00.000Z",
    assignmentHistory: [],
    escalationLevel: 0,
    escalationHistory: [],
    slaStatus: "on_track",
    slaEvents: [],
    createdAt: "2026-06-14T12:00:00.000Z"
  };
}

describe("enterprise local incident updates", () => {
  it("updates status, severity, owner, timeline, and runbook evidence", () => {
    const baseSnapshot = snapshot();
    baseSnapshot.enterpriseIncidents = [incidentFixture()];
    baseSnapshot.launchWorkOrders = [workOrderFixture()];

    const result = runLocalEnterpriseIncidentUpdate({
      input: {
        id: "incident_test_001",
        status: "triaging",
        severity: "sev1",
        ownerUserId: enterpriseSnapshot.user.id,
        runbookStepId: "incident_step_ack",
        runbookStepStatus: "completed",
        evidence: "Ops bridge opened and SSO vendor ticket linked.",
        note: "Ownership accepted by command center."
      },
      snapshot: baseSnapshot,
      auditLog: [],
      now,
      timelineId: "timeline_update_001",
      createAuditLogEntry: auditEntry
    });

    expect(result.incident).toMatchObject({
      id: "incident_test_001",
      status: "triaging",
      severity: "sev1",
      ownerUserId: enterpriseSnapshot.user.id,
      ownerName: enterpriseSnapshot.user.name,
      dueAt: "2026-06-14T16:00:00.000Z",
      acknowledgedAt: now,
      updatedAt: now
    });
    expect(result.incident.runbookSteps[0]).toMatchObject({
      id: "incident_step_ack",
      status: "completed",
      evidence: "Ops bridge opened and SSO vendor ticket linked.",
      completedAt: now
    });
    expect(result.incident.timeline.map((event) => event.type).slice(0, 2)).toEqual([
      "status_changed",
      "runbook_updated"
    ]);
    expect(result.incident.timeline[0]).toMatchObject({
      id: "timeline_update_001",
      message: "Ownership accepted by command center.",
      createdAt: now
    });
    expect(result.auditLog.map((entry) => entry.action).slice(0, 2)).toEqual([
      "incident.runbook_step.updated",
      "incident.updated"
    ]);
    expect(result.auditLog[0]).toMatchObject({
      entityId: "incident_test_001",
      metadata: {
        runbookStepId: "incident_step_ack",
        runbookStepStatus: "completed",
        evidenceAttached: true
      }
    });
    expect(result.queue.total).toBe(1);
    expect(result.queue.active).toBe(1);
  });

  it("resolves linked work orders when the incident is resolved", () => {
    const baseSnapshot = snapshot();
    baseSnapshot.enterpriseIncidents = [incidentFixture()];
    baseSnapshot.launchWorkOrders = [workOrderFixture()];

    const result = runLocalEnterpriseIncidentUpdate({
      input: {
        id: "incident_test_001",
        status: "resolved"
      },
      snapshot: baseSnapshot,
      auditLog: [],
      now,
      timelineId: "timeline_resolved_001",
      createAuditLogEntry: auditEntry
    });

    expect(result.incident).toMatchObject({
      status: "resolved",
      resolvedAt: now,
      slaStatus: "resolved"
    });
    expect(result.workOrder).toMatchObject({
      id: "work_order_incident_001",
      status: "completed",
      completedAt: now,
      updatedAt: now
    });
    expect(result.snapshot.launchWorkOrders[0]).toMatchObject({
      id: "work_order_incident_001",
      status: "completed"
    });
    expect(result.queue.active).toBe(0);
    expect(result.queue.resolved).toBe(1);
  });

  it("rejects missing incidents", () => {
    expect(() =>
      runLocalEnterpriseIncidentUpdate({
        input: {
          id: "missing_incident",
          status: "triaging"
        },
        snapshot: snapshot(),
        auditLog: [],
        now,
        createAuditLogEntry: auditEntry
      })
    ).toThrow(EnterpriseApiError);
    expect(() =>
      runLocalEnterpriseIncidentUpdate({
        input: {
          id: "missing_incident",
          status: "triaging"
        },
        snapshot: snapshot(),
        auditLog: [],
        now,
        createAuditLogEntry: auditEntry
      })
    ).toThrow("Enterprise incident was not found.");
  });

  it("rejects no-op local incident updates before audit entries are created", () => {
    const baseSnapshot = snapshot();
    baseSnapshot.enterpriseIncidents = [incidentFixture()];
    const createAuditLogEntry = () => {
      throw new Error("audit should not be created for no-op incident updates");
    };

    expect(() =>
      runLocalEnterpriseIncidentUpdate({
        input: {
          id: "incident_test_001",
          note: "Reviewed but no incident field changed."
        },
        snapshot: baseSnapshot,
        auditLog: [],
        now,
        createAuditLogEntry
      })
    ).toThrow("Enterprise incident updates require at least one incident change.");

    expect(() =>
      runLocalEnterpriseIncidentUpdate({
        input: {
          evidence: "Bridge log attached.",
          id: "incident_test_001",
          runbookStepId: "incident_step_ack"
        },
        snapshot: baseSnapshot,
        auditLog: [],
        now,
        createAuditLogEntry
      })
    ).toThrow("Enterprise incident runbook updates require both step id and status.");
  });
});
