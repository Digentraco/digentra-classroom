import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { enterpriseSnapshot } from "../../src/features/enterprise/mockEnterpriseData";
import type {
  EnterpriseIncident,
  EnterpriseSnapshot
} from "../../src/features/enterprise/types";
import {
  applyEnterpriseIncidentCreationSnapshotPatch,
  applyEnterpriseIncidentSnapshotPatch,
  buildEnterpriseIncidentCreationArtifacts,
  buildUpdatedEnterpriseIncident,
  enterpriseIncidentCreatedAuditMetadata,
  enterpriseIncidentRunbookAuditMetadata,
  enterpriseIncidentUpdateAuditMetadata,
  enterpriseIncidentWorkOrderCreatedAuditMetadata,
  resolveEnterpriseIncidentOwner
} from "./enterpriseIncidentMutation";

const now = "2026-06-14T12:00:00.000Z";

function incident(overrides: Partial<EnterpriseIncident> = {}): EnterpriseIncident {
  return {
    category: "availability",
    createdAt: "2026-06-14T00:00:00.000Z",
    description: "Unit test incident.",
    dueAt: "2026-06-17T00:00:00.000Z",
    id: "incident_unit",
    impact: "Impact pending.",
    ownerRole: "school_admin",
    runbookSteps: [
      {
        dueAt: "2026-06-14T14:00:00.000Z",
        id: "step_ack",
        ownerRole: "school_admin",
        status: "pending",
        title: "Acknowledge"
      }
    ],
    severity: "sev3",
    status: "open",
    tenantId: "tenant_unit",
    timeline: [
      {
        actorId: "admin_old",
        actorName: "Previous Admin",
        createdAt: "2026-06-14T00:00:00.000Z",
        id: "timeline_created",
        message: "Created.",
        type: "created"
      }
    ],
    title: "Unit incident",
    ...overrides
  };
}

describe("enterprise incident mutation", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(now));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("resolves incident owners from actor or teacher seats", () => {
    expect(
      resolveEnterpriseIncidentOwner({
        actor: { id: "admin_001", name: "Aylin Demir" },
        ownerUserId: "admin_001",
        teachers: []
      })
    ).toEqual({ id: "admin_001", name: "Aylin Demir" });

    expect(
      resolveEnterpriseIncidentOwner({
        actor: { id: "admin_001", name: "Aylin Demir" },
        ownerUserId: "teacher_001",
        teachers: [{ id: "teacher_001", name: "Mira Khan" }]
      })
    ).toEqual({ id: "teacher_001", name: "Mira Khan" });

    expect(() =>
      resolveEnterpriseIncidentOwner({
        actor: { id: "admin_001", name: "Aylin Demir" },
        ownerUserId: "teacher_missing",
        teachers: []
      })
    ).toThrow("Incident owner was not found.");
  });

  it("builds incident creation artifacts, snapshot patches, and audit metadata", () => {
    const artifacts = buildEnterpriseIncidentCreationArtifacts({
      actor: {
        id: "admin_001",
        name: "Aylin Demir",
        tenantId: enterpriseSnapshot.tenant.id
      },
      idFactory: {
        incidentId: () => "incident_created",
        notificationId: () => "notification_created",
        timelineId: () => "timeline_created"
      },
      input: {
        category: "availability",
        createWorkOrder: true,
        description: "  SIS import is delayed. ",
        impact: "  Teachers cannot see the latest roster. ",
        note: "  Opened from monitoring. ",
        ownerUserId: "teacher_001",
        severity: "sev2",
        title: "  Roster sync delay "
      },
      now,
      owner: { id: "teacher_001", name: "Mira Khan" },
      snapshot: enterpriseSnapshot
    });
    const patched = applyEnterpriseIncidentCreationSnapshotPatch({
      incident: artifacts.incident,
      notification: artifacts.notification,
      snapshot: {
        ...enterpriseSnapshot,
        adminNotifications: [],
        enterpriseIncidents: [],
        launchWorkOrders: []
      },
      workOrder: artifacts.workOrder
    });

    expect(artifacts.notification).toMatchObject({
      entityId: "incident_created",
      id: "notification_created",
      message: "Opened from monitoring.",
      severity: "critical",
      title: "SEV2 incident: Roster sync delay"
    });
    expect(artifacts.incident).toMatchObject({
      category: "availability",
      description: "SIS import is delayed.",
      id: "incident_created",
      impact: "Teachers cannot see the latest roster.",
      notificationId: "notification_created",
      ownerName: "Mira Khan",
      ownerRole: "school_admin",
      ownerUserId: "teacher_001",
      severity: "sev2",
      slaStatus: "on_track",
      status: "open",
      title: "Roster sync delay",
      workOrderId: artifacts.workOrder?.id
    });
    expect(artifacts.incident.timeline[0]).toMatchObject({
      id: "timeline_created",
      message: "Opened from monitoring.",
      type: "created"
    });
    expect(artifacts.workOrder).toMatchObject({
      category: "incident_response",
      sourceNotificationId: "notification_created",
      status: "open",
      title: "Incident response: Roster sync delay"
    });
    expect(patched.enterpriseIncidents[0].id).toBe("incident_created");
    expect(patched.adminNotifications[0].id).toBe("notification_created");
    expect(patched.launchWorkOrders[0].id).toBe(artifacts.workOrder?.id);
    expect(
      enterpriseIncidentCreatedAuditMetadata({
        incident: artifacts.incident,
        workOrder: artifacts.workOrder
      })
    ).toEqual({
      category: "availability",
      notificationId: "notification_created",
      severity: "sev2",
      status: "open",
      workOrderId: artifacts.workOrder?.id
    });
    expect(enterpriseIncidentWorkOrderCreatedAuditMetadata(artifacts.incident)).toEqual({
      category: "availability",
      incidentId: "incident_created",
      severity: "sev2"
    });
  });

  it("builds status, owner, runbook, SLA, and timeline updates together", () => {
    let timelineCounter = 0;
    const result = buildUpdatedEnterpriseIncident({
      actor: { id: "admin_001", name: "Aylin Demir" },
      incident: incident({ ownerUserId: "teacher_old", ownerName: "Old Owner" }),
      input: {
        id: "incident_unit",
        ownerUserId: "teacher_001",
        runbookStepId: "step_ack",
        runbookStepStatus: "completed",
        severity: "sev2",
        status: "triaging",
        evidence: "  Call notes attached  "
      },
      now,
      owner: { id: "teacher_001", name: "Mira Khan" },
      timelineIdFactory: () => `timeline_${++timelineCounter}`
    });

    expect(result.runbookStepUpdated).toBe(true);
    expect(result.incident).toMatchObject({
      acknowledgedAt: now,
      dueAt: "2026-06-15T00:00:00.000Z",
      ownerName: "Mira Khan",
      ownerUserId: "teacher_001",
      severity: "sev2",
      slaStatus: "on_track",
      status: "triaging",
      updatedAt: now
    });
    expect(result.incident.runbookSteps[0]).toMatchObject({
      completedAt: now,
      evidence: "Call notes attached",
      status: "completed"
    });
    expect(result.incident.timeline.map((item) => item.type)).toEqual([
      "status_changed",
      "owner_changed",
      "runbook_updated",
      "created"
    ]);
    expect(result.incident.timeline.slice(0, 3).map((item) => item.id)).toEqual([
      "timeline_1",
      "timeline_2",
      "timeline_3"
    ]);
  });

  it("patches resolved incident work orders and exposes audit metadata", () => {
    const previousIncident = incident({ workOrderId: "work_order_incident" });
    const nextIncident = {
      ...previousIncident,
      status: "resolved" as const,
      resolvedAt: now,
      slaStatus: "resolved" as const
    };
    const snapshot = {
      enterpriseIncidents: [previousIncident],
      launchWorkOrders: [
        {
          id: "work_order_incident",
          status: "open"
        }
      ],
      tenant: { id: "tenant_unit" }
    } as EnterpriseSnapshot;

    const patched = applyEnterpriseIncidentSnapshotPatch({
      incidentId: previousIncident.id,
      nextIncident,
      now,
      previousIncident,
      snapshot
    });

    expect(patched.enterpriseIncidents[0].status).toBe("resolved");
    expect(patched.launchWorkOrders[0]).toMatchObject({
      completedAt: now,
      status: "completed",
      updatedAt: now
    });
    expect(
      enterpriseIncidentRunbookAuditMetadata({
        evidence: " attached ",
        id: previousIncident.id,
        runbookStepId: "step_ack",
        runbookStepStatus: "completed"
      })
    ).toEqual({
      evidenceAttached: true,
      runbookStepId: "step_ack",
      runbookStepStatus: "completed"
    });
    expect(enterpriseIncidentUpdateAuditMetadata(nextIncident)).toEqual({
      ownerUserId: null,
      severity: "sev3",
      slaStatus: "resolved",
      status: "resolved"
    });
  });
});
