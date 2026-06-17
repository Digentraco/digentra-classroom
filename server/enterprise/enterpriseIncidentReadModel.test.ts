import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type {
  EnterpriseIncident,
  EnterpriseSnapshot
} from "../../src/features/enterprise/types";
import {
  buildEnterpriseIncidentQueueSummary,
  enterpriseIncidentSlaStatus,
  incidentDueAt,
  incidentResolutionHours
} from "./enterpriseIncidentReadModel";

const now = new Date("2026-06-14T12:00:00.000Z");

function incident(overrides: Partial<EnterpriseIncident>): EnterpriseIncident {
  return {
    category: "availability",
    createdAt: "2026-06-14T00:00:00.000Z",
    description: "Unit test incident.",
    dueAt: "2026-06-14T18:00:00.000Z",
    id: "incident_unit",
    impact: "Impact pending.",
    ownerRole: "school_admin",
    runbookSteps: [],
    severity: "sev3",
    status: "open",
    tenantId: "tenant_unit",
    timeline: [],
    title: "Unit incident",
    ...overrides
  };
}

function snapshot(incidents: EnterpriseIncident[]): EnterpriseSnapshot {
  return {
    enterpriseIncidents: incidents,
    tenant: { id: "tenant_unit" }
  } as EnterpriseSnapshot;
}

describe("enterprise incident read model", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(now);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("calculates severity-based incident due dates", () => {
    expect(incidentResolutionHours("sev1")).toBe(4);
    expect(incidentResolutionHours("sev2")).toBe(24);
    expect(incidentResolutionHours("sev3")).toBe(72);
    expect(incidentResolutionHours("sev4")).toBe(168);
    expect(incidentDueAt("2026-06-14T00:00:00.000Z", "sev1")).toBe("2026-06-14T04:00:00.000Z");
    expect(incidentDueAt("not-a-date", "sev2")).toBe("2026-06-15T12:00:00.000Z");
  });

  it("classifies incident SLA status from due date and status", () => {
    expect(enterpriseIncidentSlaStatus(incident({ status: "resolved" }))).toBe("resolved");
    expect(enterpriseIncidentSlaStatus(incident({ dueAt: "not-a-date" }))).toBe("on_track");
    expect(enterpriseIncidentSlaStatus(incident({ dueAt: "2026-06-14T17:00:00.000Z" }))).toBe("due_soon");
    expect(enterpriseIncidentSlaStatus(incident({ dueAt: "2026-06-14T11:00:00.000Z" }))).toBe("breached");
    expect(enterpriseIncidentSlaStatus(incident({ dueAt: "2026-06-15T12:00:00.000Z" }))).toBe("on_track");
  });

  it("summarizes incident queues with active severity, SLA counts, and newest-first rows", () => {
    const queue = buildEnterpriseIncidentQueueSummary(
      snapshot([
        incident({
          createdAt: "2026-06-14T09:00:00.000Z",
          dueAt: "2026-06-14T13:00:00.000Z",
          id: "due_soon_sev1",
          severity: "sev1",
          status: "open"
        }),
        incident({
          createdAt: "2026-06-14T10:00:00.000Z",
          dueAt: "2026-06-14T11:00:00.000Z",
          id: "breached_sev2",
          severity: "sev2",
          status: "triaging"
        }),
        incident({
          createdAt: "2026-06-14T08:00:00.000Z",
          dueAt: "2026-06-15T12:00:00.000Z",
          id: "resolved",
          severity: "sev1",
          status: "resolved"
        }),
        incident({
          createdAt: "2026-06-14T07:00:00.000Z",
          dueAt: "2026-06-13T12:00:00.000Z",
          id: "postmortem",
          severity: "sev4",
          status: "postmortem_required"
        })
      ])
    );

    expect(queue).toMatchObject({
      active: 3,
      breached: 2,
      dueSoon: 1,
      open: 1,
      postmortemRequired: 1,
      resolved: 1,
      sev1: 1,
      sev2: 1,
      tenantId: "tenant_unit",
      total: 4,
      triaging: 1
    });
    expect(queue.incidents.map((item) => item.id)).toEqual([
      "breached_sev2",
      "due_soon_sev1",
      "resolved",
      "postmortem"
    ]);
  });
});
