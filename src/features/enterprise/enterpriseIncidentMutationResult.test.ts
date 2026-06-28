import { describe, expect, it } from "vitest";
import { hydrateEnterpriseIncidentMutationResult } from "./enterpriseIncidentMutationResult";
import { enterpriseSnapshot } from "./mockEnterpriseData";
import type { EnterpriseIncidentMutationResult, EnterpriseSnapshot } from "./types";

function cloneSnapshot(): EnterpriseSnapshot {
  return structuredClone(enterpriseSnapshot);
}

describe("hydrate enterprise incident mutation result", () => {
  it("keeps full mutation snapshots authoritative when the API returns one", () => {
    const previousSnapshot = cloneSnapshot();
    const snapshot = {
      ...cloneSnapshot(),
      enterpriseIncidents: []
    };
    const result: EnterpriseIncidentMutationResult = {
      snapshot,
      incident: previousSnapshot.enterpriseIncidents[0],
      queue: {
        active: 0,
        breached: 0,
        dueSoon: 0,
        generatedAt: "2026-06-20T12:00:00.000Z",
        incidents: [],
        mitigating: 0,
        open: 0,
        postmortemRequired: 0,
        resolved: 0,
        sev1: 0,
        sev2: 0,
        tenantId: previousSnapshot.tenant.id,
        total: 0,
        triaging: 0
      }
    };

    expect(hydrateEnterpriseIncidentMutationResult(previousSnapshot, result).snapshot).toBe(snapshot);
  });

  it("hydrates snapshot-less Worker incident mutation results from the previous snapshot", () => {
    const baseSnapshot = cloneSnapshot();
    const existingWorkOrder = {
      category: "incident_response" as const,
      createdAt: "2026-06-20T10:00:00.000Z",
      description: "Restore district launch incident response readiness.",
      dueAt: "2026-06-21T10:00:00.000Z",
      id: "launch_work_order_incident_001",
      organizationUnitId: baseSnapshot.organizationUnits[0]?.id ?? "org_northview",
      organizationUnitName: baseSnapshot.organizationUnits[0]?.name ?? "Northview",
      ownerName: "Ops Lead",
      priority: "high" as const,
      status: "in_progress" as const,
      tenantId: baseSnapshot.tenant.id,
      title: "Resolve incident response work order",
      updatedAt: "2026-06-20T10:00:00.000Z"
    };
    const existingIncident = {
      category: "availability" as const,
      createdAt: "2026-06-20T10:00:00.000Z",
      description: "Launch operations incident.",
      dueAt: "2026-06-21T10:00:00.000Z",
      id: "incident_001",
      impact: "Launch operations queue is delayed.",
      ownerRole: "school_admin" as const,
      runbookSteps: [],
      severity: "sev2" as const,
      status: "mitigating" as const,
      tenantId: baseSnapshot.tenant.id,
      timeline: [],
      title: "Launch operation delay",
      updatedAt: "2026-06-20T10:00:00.000Z",
      workOrderId: existingWorkOrder.id
    };
    const previousSnapshot = {
      ...baseSnapshot,
      enterpriseIncidents: [existingIncident],
      launchWorkOrders: [existingWorkOrder, ...baseSnapshot.launchWorkOrders]
    };
    const incident = {
      ...existingIncident,
      status: "resolved" as const,
      ownerName: "Ava Teacher",
      resolvedAt: "2026-06-20T12:00:00.000Z",
      updatedAt: "2026-06-20T12:00:00.000Z"
    };
    const workOrder = {
      ...existingWorkOrder,
      status: "completed" as const,
      completedAt: "2026-06-20T12:00:00.000Z",
      updatedAt: "2026-06-20T12:00:00.000Z"
    };

    const hydrated = hydrateEnterpriseIncidentMutationResult(previousSnapshot, {
      incident,
      queue: {
        active: 0,
        breached: 0,
        dueSoon: 0,
        generatedAt: "2026-06-20T12:00:00.000Z",
        incidents: [incident],
        mitigating: 0,
        open: 0,
        postmortemRequired: 0,
        resolved: 1,
        sev1: 0,
        sev2: 0,
        tenantId: previousSnapshot.tenant.id,
        total: 1,
        triaging: 0
      },
      workOrder
    });

    expect(hydrated.snapshot.enterpriseIncidents.find((candidate) => candidate.id === incident.id)).toEqual(
      incident
    );
    expect(hydrated.snapshot.launchWorkOrders.find((candidate) => candidate.id === workOrder?.id)).toEqual(
      workOrder
    );
    expect(hydrated.queue.resolved).toBe(1);
  });

  it("rejects malformed or cross-tenant snapshot-less Worker incident results", () => {
    const previousSnapshot = cloneSnapshot();
    const incident = {
      category: "availability" as const,
      createdAt: "2026-06-20T10:00:00.000Z",
      description: "Launch operations incident.",
      dueAt: "2026-06-21T10:00:00.000Z",
      id: "incident_cross_tenant",
      impact: "Launch operations queue is delayed.",
      ownerRole: "school_admin" as const,
      runbookSteps: [],
      severity: "sev2" as const,
      status: "open" as const,
      tenantId: "tenant_other",
      timeline: [],
      title: "Launch operation delay",
      updatedAt: "2026-06-20T10:00:00.000Z"
    };

    expect(() =>
      hydrateEnterpriseIncidentMutationResult(previousSnapshot, {
        incident,
        queue: {
          active: 1,
          breached: 0,
          dueSoon: 0,
          generatedAt: "2026-06-20T12:00:00.000Z",
          incidents: [incident],
          mitigating: 0,
          open: 1,
          postmortemRequired: 0,
          resolved: 0,
          sev1: 0,
          sev2: 1,
          tenantId: previousSnapshot.tenant.id,
          total: 1,
          triaging: 0
        }
      })
    ).toThrow("Enterprise incident mutation result is malformed.");

    expect(() =>
      hydrateEnterpriseIncidentMutationResult(previousSnapshot, {
        incident: {
          ...incident,
          status: "unsupported" as never,
          tenantId: previousSnapshot.tenant.id
        },
        queue: {
          active: 1,
          breached: 0,
          dueSoon: 0,
          generatedAt: "2026-06-20T12:00:00.000Z",
          incidents: [],
          mitigating: 0,
          open: 1,
          postmortemRequired: 0,
          resolved: 0,
          sev1: 0,
          sev2: 1,
          tenantId: previousSnapshot.tenant.id,
          total: 1,
          triaging: 0
        }
      })
    ).toThrow("Enterprise incident mutation result is malformed.");
  });
});
