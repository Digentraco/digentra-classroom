import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { enterpriseSnapshot } from "../../src/features/enterprise/mockEnterpriseData";
import type {
  AuditLogEntry,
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
  resolveEnterpriseIncidentOwner,
  runEnterpriseIncidentCreationWorkflow,
  runEnterpriseIncidentUpdateWorkflow
} from "./enterpriseIncidentMutation";
import type { EnterpriseStateFile } from "./enterpriseStateTypes";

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

  it("creates incidents from the authoritative base snapshot when file state is stale", async () => {
    const teacher = enterpriseSnapshot.teachers[0];
    const baseSnapshot = {
      ...enterpriseSnapshot,
      adminNotifications: [],
      enterpriseIncidents: [],
      launchWorkOrders: [],
      teachers: [teacher]
    };
    let state: EnterpriseStateFile = {
      auditLog: [],
      schemaVersion: 1,
      snapshot: {
        ...baseSnapshot,
        teachers: [],
        tenant: {
          ...baseSnapshot.tenant,
          id: "stale_tenant"
        }
      },
      updatedAt: now
    };
    const actor = {
      id: "admin_001",
      name: "Aylin Demir",
      tenantId: enterpriseSnapshot.tenant.id
    };

    const result = await runEnterpriseIncidentCreationWorkflow({
      actor,
      baseSnapshot,
      dependencies: {
        assertTenantScoped: (scopedActor, tenantId) => {
          expect(scopedActor).toBe(actor);
          expect(tenantId).toBe(actor.tenantId);
        },
        createAuditLogEntry: (
          auditActor,
          action,
          entityType,
          entityId,
          metadata
        ): AuditLogEntry => ({
          action,
          actorId: auditActor.id,
          actorName: auditActor.name,
          actorRoles: ["owner"],
          createdAt: now,
          entityId,
          entityType,
          id: `audit_${action}`,
          metadata,
          tenantId: auditActor.tenantId
        }),
        loadState: async () => state,
        updateState: async (mutator) => {
          state = mutator(state);
          return state;
        }
      },
      request: {
        category: "availability",
        createWorkOrder: false,
        description: "Roster sync delay is blocking launch readiness.",
        ownerUserId: teacher.id,
        severity: "sev3",
        title: "Roster sync delay"
      }
    });

    expect(result.incident).toMatchObject({
      ownerName: teacher.name,
      ownerUserId: teacher.id,
      tenantId: enterpriseSnapshot.tenant.id
    });
    expect(state.snapshot.enterpriseIncidents[0].ownerName).toBe(teacher.name);
  });

  it("updates incidents from the authoritative base snapshot when file state is stale", async () => {
    const previousIncident = incident({ workOrderId: "work_order_incident" });
    const baseSnapshot = {
      ...enterpriseSnapshot,
      enterpriseIncidents: [previousIncident],
      launchWorkOrders: [
        {
          id: "work_order_incident",
          status: "open"
        }
      ]
    } as EnterpriseSnapshot;
    let state: EnterpriseStateFile = {
      auditLog: [],
      schemaVersion: 1,
      snapshot: {
        ...baseSnapshot,
        enterpriseIncidents: [],
        tenant: {
          ...baseSnapshot.tenant,
          id: "stale_tenant"
        }
      },
      updatedAt: now
    };
    const actor = {
      id: "admin_001",
      name: "Aylin Demir",
      tenantId: "tenant_unit"
    };

    const result = await runEnterpriseIncidentUpdateWorkflow({
      actor,
      baseSnapshot,
      dependencies: {
        assertTenantScoped: (scopedActor, tenantId) => {
          expect(scopedActor).toBe(actor);
          expect(tenantId).toBe(scopedActor.tenantId);
        },
        createAuditLogEntry: (
          auditActor,
          action,
          entityType,
          entityId,
          metadata
        ): AuditLogEntry => ({
          action,
          actorId: auditActor.id,
          actorName: auditActor.name,
          actorRoles: ["owner"],
          createdAt: now,
          entityId,
          entityType,
          id: `audit_${action}`,
          metadata,
          tenantId: auditActor.tenantId
        }),
        loadState: async () => state,
        updateState: async (mutator) => {
          state = mutator(state);
          return state;
        }
      },
      request: {
        id: previousIncident.id,
        status: "resolved"
      }
    });

    expect(result.incident.status).toBe("resolved");
    expect(state.snapshot.enterpriseIncidents[0]).toMatchObject({
      id: previousIncident.id,
      status: "resolved"
    });
    expect(state.snapshot.launchWorkOrders[0]).toMatchObject({
      id: "work_order_incident",
      status: "completed"
    });
  });
});
