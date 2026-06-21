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
  runEnterpriseIncidentUpdateWorkflow,
  type EnterpriseIncidentWorkflowDependencies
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

const workflowActor = {
  id: "admin_001",
  name: "Aylin Demir",
  tenantId: "tenant_unit"
};

function workflowDependencies(
  stateRef: { state: EnterpriseStateFile }
): EnterpriseIncidentWorkflowDependencies<typeof workflowActor> {
  return {
    assertTenantScoped: vi.fn(),
    createAuditLogEntry: vi.fn(
      (_actor, action, entityType, entityId, metadata): AuditLogEntry => ({
        action,
        actorId: workflowActor.id,
        actorName: workflowActor.name,
        actorRoles: ["owner"],
        createdAt: now,
        entityId,
        entityType,
        id: `audit_${action}`,
        metadata,
        tenantId: workflowActor.tenantId
      })
    ),
    loadState: vi.fn(async () => stateRef.state),
    updateState: vi.fn(async (mutator) => {
      stateRef.state = mutator(stateRef.state);
      return stateRef.state;
    })
  };
}

describe("enterprise incident mutation", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(now));
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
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
          expect(scopedActor).toMatchObject(actor);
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
          tenantId: "tenant_unit",
          status: "open"
        }
      ],
      tenant: { ...enterpriseSnapshot.tenant, id: "tenant_unit" }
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
          expect(scopedActor).toMatchObject(actor);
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

  it("rejects malformed incident creation input before state access", async () => {
    const stateRef = {
      state: {
        auditLog: [],
        schemaVersion: 1,
        snapshot: {
          ...enterpriseSnapshot,
          tenant: { ...enterpriseSnapshot.tenant, id: workflowActor.tenantId }
        },
        updatedAt: now
      } as EnterpriseStateFile
    };
    const dependencies = workflowDependencies(stateRef);

    await expect(
      runEnterpriseIncidentCreationWorkflow({
        actor: workflowActor,
        dependencies,
        request: {
          category: "availability",
          description: "Roster outage\u0000details",
          severity: "sev0",
          tenantId: "tenant_injection",
          title: "../incident"
        } as never
      })
    ).rejects.toMatchObject({
      status: 400
    });

    expect(dependencies.loadState).not.toHaveBeenCalled();
    expect(dependencies.updateState).not.toHaveBeenCalled();
    expect(dependencies.createAuditLogEntry).not.toHaveBeenCalled();

    await expect(
      runEnterpriseIncidentUpdateWorkflow({
        actor: workflowActor,
        dependencies,
        request: {
          id: "incident_unit",
          note: "Reviewed without changing the incident."
        } as never
      })
    ).rejects.toMatchObject({
      message: expect.stringContaining(
        "Enterprise incident updates require at least one incident change."
      ),
      status: 400
    });

    expect(dependencies.loadState).not.toHaveBeenCalled();
    expect(dependencies.updateState).not.toHaveBeenCalled();
    expect(dependencies.createAuditLogEntry).not.toHaveBeenCalled();
  });

  it("rejects malformed incident update input before state access", async () => {
    const stateRef = {
      state: {
        auditLog: [],
        schemaVersion: 1,
        snapshot: {
          ...enterpriseSnapshot,
          enterpriseIncidents: [incident({ tenantId: workflowActor.tenantId })],
          tenant: { ...enterpriseSnapshot.tenant, id: workflowActor.tenantId }
        },
        updatedAt: now
      } as EnterpriseStateFile
    };
    const dependencies = workflowDependencies(stateRef);

    await expect(
      runEnterpriseIncidentUpdateWorkflow({
        actor: workflowActor,
        dependencies,
        request: {
          evidence: "runbook\u0000evidence",
          id: "../incident_unit",
          ownerUserId: "teacher/escape",
          status: "closed",
          unexpected: "tenant_override"
        } as never
      })
    ).rejects.toMatchObject({
      status: 400
    });

    expect(dependencies.loadState).not.toHaveBeenCalled();
    expect(dependencies.updateState).not.toHaveBeenCalled();
    expect(dependencies.createAuditLogEntry).not.toHaveBeenCalled();
  });

  it("rejects malformed incident creation actors before state access", async () => {
    const stateRef = {
      state: {
        auditLog: [],
        schemaVersion: 1,
        snapshot: {
          ...enterpriseSnapshot,
          tenant: { ...enterpriseSnapshot.tenant, id: workflowActor.tenantId }
        },
        updatedAt: now
      } as EnterpriseStateFile
    };
    const dependencies = workflowDependencies(stateRef);

    await expect(
      runEnterpriseIncidentCreationWorkflow({
        actor: {
          ...workflowActor,
          tenantId: "tenant\nunit"
        } as typeof workflowActor,
        dependencies,
        request: {
          category: "availability",
          description: "Roster sync outage.",
          severity: "sev2",
          title: "Roster sync outage"
        }
      })
    ).rejects.toMatchObject({
      message: expect.stringContaining("Enterprise incident workflow actor is invalid"),
      status: 400
    });

    expect(dependencies.loadState).not.toHaveBeenCalled();
    expect(dependencies.updateState).not.toHaveBeenCalled();
    expect(dependencies.createAuditLogEntry).not.toHaveBeenCalled();
  });

  it("rejects malformed incident update actors before state access", async () => {
    const stateRef = {
      state: {
        auditLog: [],
        schemaVersion: 1,
        snapshot: {
          ...enterpriseSnapshot,
          enterpriseIncidents: [incident({ tenantId: workflowActor.tenantId })],
          tenant: { ...enterpriseSnapshot.tenant, id: workflowActor.tenantId }
        },
        updatedAt: now
      } as EnterpriseStateFile
    };
    const dependencies = workflowDependencies(stateRef);

    await expect(
      runEnterpriseIncidentUpdateWorkflow({
        actor: {
          ...workflowActor,
          tenantId: "tenant\nunit"
        } as typeof workflowActor,
        dependencies,
        request: {
          id: "incident_unit",
          status: "triaging"
        }
      })
    ).rejects.toMatchObject({
      message: expect.stringContaining("Enterprise incident workflow actor is invalid"),
      status: 400
    });

    expect(dependencies.loadState).not.toHaveBeenCalled();
    expect(dependencies.updateState).not.toHaveBeenCalled();
    expect(dependencies.createAuditLogEntry).not.toHaveBeenCalled();
  });

  it("rejects cross-tenant incident creation base snapshots before state access", async () => {
    const stateRef = {
      state: {
        auditLog: [],
        schemaVersion: 1,
        snapshot: {
          ...enterpriseSnapshot,
          tenant: { ...enterpriseSnapshot.tenant, id: workflowActor.tenantId }
        },
        updatedAt: now
      } as EnterpriseStateFile
    };
    const dependencies = workflowDependencies(stateRef);

    await expect(
      runEnterpriseIncidentCreationWorkflow({
        actor: workflowActor,
        baseSnapshot: {
          ...enterpriseSnapshot,
          tenant: { ...enterpriseSnapshot.tenant, id: "tenant_other" }
        },
        dependencies,
        request: {
          category: "availability",
          description: "Roster sync outage.",
          severity: "sev2",
          title: "Roster sync outage"
        }
      })
    ).rejects.toMatchObject({
      message: "Enterprise incident creation base snapshot is not scoped to the acting tenant.",
      status: 403
    });

    expect(dependencies.loadState).not.toHaveBeenCalled();
    expect(dependencies.updateState).not.toHaveBeenCalled();
    expect(dependencies.createAuditLogEntry).not.toHaveBeenCalled();
  });

  it("rejects cross-tenant incident update base snapshots before state access", async () => {
    const stateRef = {
      state: {
        auditLog: [],
        schemaVersion: 1,
        snapshot: {
          ...enterpriseSnapshot,
          enterpriseIncidents: [incident({ tenantId: workflowActor.tenantId })],
          tenant: { ...enterpriseSnapshot.tenant, id: workflowActor.tenantId }
        },
        updatedAt: now
      } as EnterpriseStateFile
    };
    const dependencies = workflowDependencies(stateRef);

    await expect(
      runEnterpriseIncidentUpdateWorkflow({
        actor: workflowActor,
        baseSnapshot: {
          ...enterpriseSnapshot,
          enterpriseIncidents: [incident({ tenantId: workflowActor.tenantId })],
          tenant: { ...enterpriseSnapshot.tenant, id: "tenant_other" }
        },
        dependencies,
        request: {
          id: "incident_unit",
          status: "triaging"
        }
      })
    ).rejects.toMatchObject({
      message: "Enterprise incident update base snapshot is not scoped to the acting tenant.",
      status: 403
    });

    expect(dependencies.loadState).not.toHaveBeenCalled();
    expect(dependencies.updateState).not.toHaveBeenCalled();
    expect(dependencies.createAuditLogEntry).not.toHaveBeenCalled();
  });

  it("rejects cross-tenant incident creation live state before audit writes", async () => {
    const stateRef = {
      state: {
        auditLog: [],
        schemaVersion: 1,
        snapshot: {
          ...enterpriseSnapshot,
          enterpriseIncidents: [],
          tenant: { ...enterpriseSnapshot.tenant, id: workflowActor.tenantId }
        },
        updatedAt: now
      } as EnterpriseStateFile
    };
    const dependencies = workflowDependencies(stateRef);
    const updateState = dependencies.updateState as unknown as {
      mockImplementationOnce: (
        implementation: (
          mutator: (state: EnterpriseStateFile) => EnterpriseStateFile
        ) => Promise<EnterpriseStateFile>
      ) => void;
    };
    updateState.mockImplementationOnce(async (mutator) => {
      stateRef.state = {
        ...stateRef.state,
        snapshot: {
          ...stateRef.state.snapshot,
          tenant: { ...stateRef.state.snapshot.tenant, id: "tenant_other" }
        }
      };
      stateRef.state = mutator(stateRef.state);
      return stateRef.state;
    });

    await expect(
      runEnterpriseIncidentCreationWorkflow({
        actor: workflowActor,
        dependencies,
        request: {
          category: "availability",
          description: "Roster sync outage.",
          severity: "sev2",
          title: "Roster sync outage"
        }
      })
    ).rejects.toMatchObject({
      message: "Enterprise incident creation live snapshot is not scoped to the acting tenant.",
      status: 403
    });

    expect(dependencies.updateState).toHaveBeenCalledTimes(1);
    expect(dependencies.createAuditLogEntry).not.toHaveBeenCalled();
  });

  it("rejects cross-tenant incident update live state before audit writes", async () => {
    const stateRef = {
      state: {
        auditLog: [],
        schemaVersion: 1,
        snapshot: {
          ...enterpriseSnapshot,
          enterpriseIncidents: [incident({ tenantId: workflowActor.tenantId })],
          tenant: { ...enterpriseSnapshot.tenant, id: workflowActor.tenantId }
        },
        updatedAt: now
      } as EnterpriseStateFile
    };
    const dependencies = workflowDependencies(stateRef);
    const updateState = dependencies.updateState as unknown as {
      mockImplementationOnce: (
        implementation: (
          mutator: (state: EnterpriseStateFile) => EnterpriseStateFile
        ) => Promise<EnterpriseStateFile>
      ) => void;
    };
    updateState.mockImplementationOnce(async (mutator) => {
      stateRef.state = {
        ...stateRef.state,
        snapshot: {
          ...stateRef.state.snapshot,
          tenant: { ...stateRef.state.snapshot.tenant, id: "tenant_other" }
        }
      };
      stateRef.state = mutator(stateRef.state);
      return stateRef.state;
    });

    await expect(
      runEnterpriseIncidentUpdateWorkflow({
        actor: workflowActor,
        dependencies,
        request: {
          id: "incident_unit",
          status: "triaging"
        }
      })
    ).rejects.toMatchObject({
      message: "Enterprise incident update live snapshot is not scoped to the acting tenant.",
      status: 403
    });

    expect(dependencies.updateState).toHaveBeenCalledTimes(1);
    expect(dependencies.createAuditLogEntry).not.toHaveBeenCalled();
  });

  it("rejects cross-tenant persisted production incident creation snapshots", async () => {
    vi.stubEnv("APP_ENV", "production");
    vi.stubEnv("ENTERPRISE_STATE_BACKEND", "postgres");

    const baseSnapshot: EnterpriseSnapshot = {
      ...enterpriseSnapshot,
      adminNotifications: [],
      enterpriseIncidents: [],
      launchWorkOrders: [],
      tenant: { ...enterpriseSnapshot.tenant, id: workflowActor.tenantId }
    };
    const stateRef = {
      state: {
        auditLog: [],
        schemaVersion: 1,
        snapshot: baseSnapshot,
        updatedAt: now
      } as EnterpriseStateFile
    };
    const dependencies = workflowDependencies(stateRef);
    dependencies.loadState = vi.fn(async () => {
      throw new Error("Production incident create must not load JSON state.");
    });
    dependencies.updateState = vi.fn(async () => {
      throw new Error("Production incident create must not update JSON state.");
    });
    dependencies.persistEnterpriseIncidentMutationToPostgres = vi.fn(
      async (input: {
        auditLog: AuditLogEntry[];
        snapshot: EnterpriseSnapshot;
      }): Promise<EnterpriseSnapshot> => ({
        ...input.snapshot,
        tenant: { ...input.snapshot.tenant, id: "tenant_other" }
      })
    );

    await expect(
      runEnterpriseIncidentCreationWorkflow({
        actor: workflowActor,
        baseSnapshot,
        dependencies,
        request: {
          category: "availability",
          createWorkOrder: false,
          description: "Production roster sync outage.",
          severity: "sev2",
          title: "Roster sync outage"
        }
      })
    ).rejects.toMatchObject({
      message: "Persisted enterprise incident creation snapshot is not scoped to the acting tenant.",
      status: 403
    });

    expect(dependencies.persistEnterpriseIncidentMutationToPostgres).toHaveBeenCalledTimes(1);
    expect(dependencies.loadState).not.toHaveBeenCalled();
    expect(dependencies.updateState).not.toHaveBeenCalled();
  });

  it("rejects cross-tenant persisted production incident update records", async () => {
    vi.stubEnv("APP_ENV", "production");
    vi.stubEnv("ENTERPRISE_STATE_BACKEND", "postgres");

    const previousIncident = incident({ tenantId: workflowActor.tenantId });
    const baseSnapshot: EnterpriseSnapshot = {
      ...enterpriseSnapshot,
      enterpriseIncidents: [previousIncident],
      launchWorkOrders: [],
      tenant: { ...enterpriseSnapshot.tenant, id: workflowActor.tenantId }
    };
    const stateRef = {
      state: {
        auditLog: [],
        schemaVersion: 1,
        snapshot: baseSnapshot,
        updatedAt: now
      } as EnterpriseStateFile
    };
    const dependencies = workflowDependencies(stateRef);
    dependencies.loadState = vi.fn(async () => {
      throw new Error("Production incident update must not load JSON state.");
    });
    dependencies.updateState = vi.fn(async () => {
      throw new Error("Production incident update must not update JSON state.");
    });
    dependencies.persistEnterpriseIncidentMutationToPostgres = vi.fn(
      async (input: {
        auditLog: AuditLogEntry[];
        snapshot: EnterpriseSnapshot;
      }): Promise<EnterpriseSnapshot> => ({
        ...input.snapshot,
        enterpriseIncidents: input.snapshot.enterpriseIncidents.map((item) =>
          item.id === previousIncident.id
            ? { ...item, tenantId: "tenant_other" }
            : item
        )
      })
    );

    await expect(
      runEnterpriseIncidentUpdateWorkflow({
        actor: workflowActor,
        baseSnapshot,
        dependencies,
        request: {
          id: previousIncident.id,
          status: "triaging"
        }
      })
    ).rejects.toMatchObject({
      message: "Enterprise incident record is not scoped to the acting tenant.",
      status: 403
    });

    expect(dependencies.persistEnterpriseIncidentMutationToPostgres).toHaveBeenCalledTimes(1);
    expect(dependencies.loadState).not.toHaveBeenCalled();
    expect(dependencies.updateState).not.toHaveBeenCalled();
  });

  it("persists production incident creation through PostgreSQL authority without file mutation", async () => {
    vi.stubEnv("APP_ENV", "production");
    vi.stubEnv("ENTERPRISE_STATE_BACKEND", "postgres");

    const baseSnapshot: EnterpriseSnapshot = {
      ...enterpriseSnapshot,
      adminNotifications: [],
      enterpriseIncidents: [],
      launchWorkOrders: [],
      tenant: { ...enterpriseSnapshot.tenant, id: workflowActor.tenantId }
    };
    const stateRef = {
      state: {
        auditLog: [],
        schemaVersion: 1,
        snapshot: baseSnapshot,
        updatedAt: now
      } as EnterpriseStateFile
    };
    const dependencies = workflowDependencies(stateRef);
    dependencies.loadState = vi.fn(async () => {
      throw new Error("Production incident create must not load JSON state.");
    });
    dependencies.updateState = vi.fn(async () => {
      throw new Error("Production incident create must not update JSON state.");
    });
    dependencies.persistEnterpriseIncidentMutationToPostgres = vi.fn(
      async ({ snapshot }) => snapshot
    );

    const result = await runEnterpriseIncidentCreationWorkflow({
      actor: workflowActor,
      baseSnapshot,
      dependencies,
      request: {
        category: "availability",
        createWorkOrder: false,
        description: "Production roster sync outage.",
        severity: "sev2",
        title: "Roster sync outage"
      }
    });

    expect(result.incident).toMatchObject({
      category: "availability",
      severity: "sev2",
      status: "open",
      tenantId: workflowActor.tenantId,
      title: "Roster sync outage"
    });
    expect(dependencies.loadState).not.toHaveBeenCalled();
    expect(dependencies.updateState).not.toHaveBeenCalled();
    expect(dependencies.persistEnterpriseIncidentMutationToPostgres).toHaveBeenCalledWith({
      auditLog: [
        expect.objectContaining({
          action: "incident.created",
          entityType: "enterprise_incident",
          tenantId: workflowActor.tenantId
        })
      ],
      snapshot: expect.objectContaining({
        enterpriseIncidents: [
          expect.objectContaining({
            title: "Roster sync outage",
            tenantId: workflowActor.tenantId
          })
        ],
        tenant: expect.objectContaining({ id: workflowActor.tenantId })
      })
    });
  });

  it("persists production incident updates through PostgreSQL authority without file mutation", async () => {
    vi.stubEnv("APP_ENV", "production");
    vi.stubEnv("ENTERPRISE_STATE_BACKEND", "postgres");

    const previousIncident = incident({ tenantId: workflowActor.tenantId });
    const baseSnapshot: EnterpriseSnapshot = {
      ...enterpriseSnapshot,
      enterpriseIncidents: [previousIncident],
      launchWorkOrders: [],
      tenant: { ...enterpriseSnapshot.tenant, id: workflowActor.tenantId }
    };
    const stateRef = {
      state: {
        auditLog: [],
        schemaVersion: 1,
        snapshot: baseSnapshot,
        updatedAt: now
      } as EnterpriseStateFile
    };
    const dependencies = workflowDependencies(stateRef);
    dependencies.loadState = vi.fn(async () => {
      throw new Error("Production incident update must not load JSON state.");
    });
    dependencies.updateState = vi.fn(async () => {
      throw new Error("Production incident update must not update JSON state.");
    });
    dependencies.persistEnterpriseIncidentMutationToPostgres = vi.fn(
      async ({ snapshot }) => snapshot
    );

    const result = await runEnterpriseIncidentUpdateWorkflow({
      actor: workflowActor,
      baseSnapshot,
      dependencies,
      request: {
        evidence: "Acknowledged by incident commander.",
        id: previousIncident.id,
        runbookStepId: "step_ack",
        runbookStepStatus: "completed",
        status: "triaging"
      }
    });

    expect(result.incident).toMatchObject({
      id: previousIncident.id,
      status: "triaging",
      tenantId: workflowActor.tenantId
    });
    expect(result.incident.runbookSteps[0]).toMatchObject({
      evidence: "Acknowledged by incident commander.",
      status: "completed"
    });
    expect(dependencies.loadState).not.toHaveBeenCalled();
    expect(dependencies.updateState).not.toHaveBeenCalled();
    expect(dependencies.persistEnterpriseIncidentMutationToPostgres).toHaveBeenCalledWith({
      auditLog: [
        expect.objectContaining({
          action: "incident.runbook_step.updated",
          entityId: previousIncident.id,
          entityType: "enterprise_incident",
          tenantId: workflowActor.tenantId
        }),
        expect.objectContaining({
          action: "incident.updated",
          entityId: previousIncident.id,
          entityType: "enterprise_incident",
          tenantId: workflowActor.tenantId
        })
      ],
      snapshot: expect.objectContaining({
        enterpriseIncidents: [
          expect.objectContaining({
            id: previousIncident.id,
            status: "triaging",
            tenantId: workflowActor.tenantId
          })
        ],
        tenant: expect.objectContaining({ id: workflowActor.tenantId })
      })
    });
  });

  it("requires PostgreSQL authority before production incident mutations", async () => {
    vi.stubEnv("APP_ENV", "production");
    vi.stubEnv("ENTERPRISE_STATE_BACKEND", "postgres");

    const baseSnapshot: EnterpriseSnapshot = {
      ...enterpriseSnapshot,
      enterpriseIncidents: [incident({ tenantId: workflowActor.tenantId })],
      tenant: { ...enterpriseSnapshot.tenant, id: workflowActor.tenantId }
    };
    const stateRef = {
      state: {
        auditLog: [],
        schemaVersion: 1,
        snapshot: baseSnapshot,
        updatedAt: now
      } as EnterpriseStateFile
    };
    const dependencies = workflowDependencies(stateRef);

    await expect(
      runEnterpriseIncidentCreationWorkflow({
        actor: workflowActor,
        dependencies,
        request: {
          category: "availability",
          description: "Production outage.",
          severity: "sev2",
          title: "Production outage"
        }
      })
    ).rejects.toThrow(
      "PostgreSQL-authoritative enterprise incident create requires a PostgreSQL-backed base snapshot."
    );

    await expect(
      runEnterpriseIncidentUpdateWorkflow({
        actor: workflowActor,
        baseSnapshot,
        dependencies,
        request: {
          id: "incident_unit",
          status: "triaging"
        }
      })
    ).rejects.toThrow(
      "PostgreSQL-authoritative enterprise incident persistence is required before incident update in production."
    );

    expect(dependencies.loadState).not.toHaveBeenCalled();
    expect(dependencies.updateState).not.toHaveBeenCalled();
  });
});
