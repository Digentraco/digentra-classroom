import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { buildIncidentRunbookSteps } from "./enterpriseIncidentRunbook";

describe("enterprise incident runbook", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-06-15T12:00:00.000Z"));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("builds deterministic sev2 response steps with role ownership and due dates", () => {
    const suffixes = ["ack1", "contain1", "notify1", "remediate1", "postmortem1"];
    const steps = buildIncidentRunbookSteps({
      createdAt: "2026-06-15T12:00:00.000Z",
      idSuffixFactory: () => suffixes.shift() ?? "fallback",
      ownerRole: "owner",
      severity: "sev2"
    });

    expect(steps).toEqual([
      {
        dueAt: "2026-06-15T14:00:00.000Z",
        id: "incident_step_ack_ack1",
        ownerRole: "owner",
        status: "pending",
        title: "Acknowledge and assign accountable owner"
      },
      {
        dueAt: "2026-06-15T20:00:00.000Z",
        id: "incident_step_contain_contain1",
        ownerRole: "owner",
        status: "pending",
        title: "Contain impact and document affected users"
      },
      {
        dueAt: "2026-06-16T00:00:00.000Z",
        id: "incident_step_notify_notify1",
        ownerRole: "school_admin",
        status: "pending",
        title: "Notify internal stakeholders and customer owner"
      },
      {
        dueAt: "2026-06-16T12:00:00.000Z",
        id: "incident_step_remediate_remediate1",
        ownerRole: "owner",
        status: "pending",
        title: "Remediate root cause and link evidence"
      },
      {
        dueAt: "2026-06-18T12:00:00.000Z",
        id: "incident_step_postmortem_postmortem1",
        ownerRole: "school_admin",
        status: "pending",
        title: "Complete postmortem and prevention actions"
      }
    ]);
  });

  it("falls back to current time when incident creation time is invalid", () => {
    const steps = buildIncidentRunbookSteps({
      createdAt: "not-a-date",
      idSuffixFactory: () => "fixed",
      ownerRole: "curriculum_lead",
      severity: "sev1"
    });

    expect(steps.map((step) => step.dueAt)).toEqual([
      "2026-06-15T12:30:00.000Z",
      "2026-06-15T14:00:00.000Z",
      "2026-06-16T00:00:00.000Z",
      "2026-06-15T16:00:00.000Z",
      "2026-06-17T16:00:00.000Z"
    ]);
    expect(steps[0].id).toBe("incident_step_ack_fixed");
  });

  it("adds AI provider regression and failover steps for AI safety incidents", () => {
    const suffixes = [
      "ack",
      "contain",
      "notify",
      "remediate",
      "postmortem",
      "freeze",
      "regression",
      "failover"
    ];
    const steps = buildIncidentRunbookSteps({
      category: "ai_safety",
      createdAt: "2026-06-15T12:00:00.000Z",
      idSuffixFactory: () => suffixes.shift() ?? "fallback",
      ownerRole: "owner",
      severity: "sev2"
    });

    expect(steps.map((step) => step.title)).toEqual([
      "Acknowledge and assign accountable owner",
      "Contain impact and document affected users",
      "Freeze risky model policy and capture provider observability",
      "Run AI evaluation regression harness and attach failing cases",
      "Apply provider failover, model rollback, or credential disablement",
      "Notify internal stakeholders and customer owner",
      "Remediate root cause and link evidence",
      "Complete postmortem and prevention actions"
    ]);
    expect(steps[3]).toMatchObject({
      ownerRole: "curriculum_lead",
      status: "pending"
    });
  });
});
