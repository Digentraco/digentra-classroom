import { afterEach, describe, expect, it, vi } from "vitest";
import { buildLocalEnterpriseRiskRegister } from "./enterpriseLocalRiskRegister";
import { enterpriseSnapshot } from "./mockEnterpriseData";
import type { EnterpriseSnapshot, PlanLimitEvent, PolicyViolation } from "./types";

function cloneSnapshot(): EnterpriseSnapshot {
  return JSON.parse(JSON.stringify(enterpriseSnapshot)) as EnterpriseSnapshot;
}

describe("enterprise local risk register", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("builds a sorted and deduplicated risk register from a snapshot", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-06-16T12:00:00.000Z"));

    const snapshot = cloneSnapshot();
    const duplicateViolation: PolicyViolation = {
      id: "violation_duplicate_policy",
      tenantId: snapshot.tenant.id,
      decisionId: "decision_duplicate_policy",
      action: "resource.share",
      severity: "critical",
      status: "open",
      actorId: snapshot.user.id,
      actorName: snapshot.user.name,
      entityType: "resource",
      entityId: "resource_duplicate",
      reasons: ["Resource sharing needs district approval evidence."],
      createdAt: "2026-06-15T09:00:00.000Z"
    };
    const blockedLimit: PlanLimitEvent = {
      id: "limit_teacher_blocked",
      tenantId: snapshot.tenant.id,
      metric: "teacher_seats",
      status: "blocked",
      message: "Teacher seat limit blocks launch expansion.",
      currentValue: 260,
      limitValue: 250,
      createdAt: "2026-06-15T10:00:00.000Z"
    };

    snapshot.sso = {
      ...snapshot.sso,
      status: "not_connected",
      enforcedForStaff: false
    };
    snapshot.tenant = {
      ...snapshot.tenant,
      billingStatus: "past_due"
    };
    snapshot.policyViolations = [duplicateViolation, duplicateViolation];
    snapshot.planLimitEvents = [blockedLimit];
    snapshot.tenantHealth = {
      ...snapshot.tenantHealth,
      status: "critical",
      score: 42,
      recommendedActions: ["Schedule executive success review."]
    };

    const register = buildLocalEnterpriseRiskRegister(snapshot);
    const ids = register.items.map((item) => item.id);

    expect(register.tenantId).toBe(snapshot.tenant.id);
    expect(register.generatedAt).toBe("2026-06-16T12:00:00.000Z");
    expect(new Set(ids).size).toBe(ids.length);
    expect(register.total).toBe(register.items.length);
    expect(register.topRisks).toEqual(register.items.slice(0, 5));
    expect(register.critical).toBe(register.items.filter((item) => item.severity === "critical").length);
    expect(register.open).toBe(register.items.filter((item) => item.status === "open").length);
    expect(register.items[0]).toMatchObject({
      severity: "critical",
      status: "open"
    });
    expect(register.items.map((item) => item.category)).toEqual(
      expect.arrayContaining(["security", "billing", "capacity", "customer_health", "policy"])
    );
  });

  it("keeps watch items behind open critical risks", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-06-16T12:00:00.000Z"));

    const snapshot = cloneSnapshot();
    snapshot.sso = {
      ...snapshot.sso,
      status: "not_connected",
      enforcedForStaff: false
    };
    snapshot.policyViolations = [
      {
        id: "violation_watch_warning",
        tenantId: snapshot.tenant.id,
        decisionId: "decision_watch_warning",
        action: "resource.share",
        severity: "warning",
        status: "acknowledged",
        actorId: snapshot.user.id,
        actorName: snapshot.user.name,
        entityType: "resource",
        entityId: "resource_watch",
        reasons: ["Resource share policy is acknowledged but not closed."],
        createdAt: "2026-06-16T11:59:00.000Z"
      }
    ];

    const register = buildLocalEnterpriseRiskRegister(snapshot);
    const firstWatchIndex = register.items.findIndex((item) => item.status === "watch");
    const firstCriticalIndex = register.items.findIndex((item) => item.severity === "critical");

    expect(firstCriticalIndex).toBeGreaterThanOrEqual(0);
    expect(firstWatchIndex).toBeGreaterThan(firstCriticalIndex);
    expect(register.items.find((item) => item.id.includes("violation_watch_warning"))).toMatchObject({
      status: "watch",
      severity: "warning"
    });
  });
});
