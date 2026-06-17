import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { EnterpriseSnapshot } from "../../src/features/enterprise/types";
import { computeTenantHealth } from "./enterpriseTenantHealth";

const now = new Date("2026-06-14T12:00:00.000Z");

function snapshot(overrides: Partial<EnterpriseSnapshot> = {}): EnterpriseSnapshot {
  return {
    analytics: {
      activeStudents: 100,
      activeTeachers: 2,
      approvalQueueCount: 0,
      averageGenerationSeconds: 3,
      byResourceType: [{ count: 80, resourceType: "worksheet" }],
      pdfExportsThisMonth: 40,
      resourcesGeneratedThisMonth: 80,
      studentAccounts: 100,
      totalAssignments: 10
    },
    customerSuccessPlan: {
      milestones: [
        { id: "milestone_training", status: "completed" },
        { id: "milestone_rollout", status: "completed" }
      ]
    },
    launchReadiness: {
      blockers: 0,
      checks: [],
      ready: true
    },
    planLimitEvents: [],
    policyViolations: [],
    rosterImportIssueQueue: [],
    teachers: [
      { id: "teacher_1", status: "active" },
      { id: "teacher_2", status: "active" }
    ],
    tenant: {
      billingEmail: "billing@district.example",
      billingStatus: "active",
      renewalAt: "2026-12-14T12:00:00.000Z"
    },
    tenantHealth: {
      generatedAt: "2026-06-01T00:00:00.000Z",
      reviewedAt: "2026-06-10T00:00:00.000Z",
      reviewedByName: "Aylin Demir",
      renewalAt: "2026-12-14T12:00:00.000Z",
      daysToRenewal: 183,
      recommendedActions: [],
      score: 90,
      signals: [],
      status: "healthy"
    },
    ...overrides
  } as EnterpriseSnapshot;
}

describe("enterprise tenant health", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(now);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("scores a strong rollout as healthy and preserves prior review metadata", () => {
    const health = computeTenantHealth(snapshot());

    expect(health).toMatchObject({
      daysToRenewal: 183,
      generatedAt: now.toISOString(),
      recommendedActions: [],
      reviewedAt: "2026-06-10T00:00:00.000Z",
      reviewedByName: "Aylin Demir",
      score: 100,
      status: "healthy"
    });
    expect(health.signals.map((signal) => signal.id)).toEqual([
      "usage_activity",
      "teacher_activation",
      "billing_status",
      "launch_readiness",
      "operational_risk",
      "success_plan",
      "renewal_window"
    ]);
    expect(health.signals.every((signal) => signal.status === "positive")).toBe(true);
  });

  it("surfaces critical health when rollout, billing, launch, capacity, and renewal signals are weak", () => {
    const health = computeTenantHealth(
      snapshot({
        analytics: {
          activeStudents: 4,
          activeTeachers: 0,
          approvalQueueCount: 4,
          averageGenerationSeconds: 12,
          byResourceType: [{ count: 4, resourceType: "worksheet" }],
          pdfExportsThisMonth: 2,
          resourcesGeneratedThisMonth: 4,
          studentAccounts: 100,
          totalAssignments: 3
        } as EnterpriseSnapshot["analytics"],
        customerSuccessPlan: {
          milestones: [
            { id: "milestone_training", status: "blocked" },
            { id: "milestone_rollout", status: "not_started" }
          ]
        } as EnterpriseSnapshot["customerSuccessPlan"],
        launchReadiness: {
          blockers: 2,
          checks: [
            {
              blocking: true,
              status: "blocked",
              title: "SSO readiness"
            },
            {
              blocking: true,
              status: "blocked",
              title: "Procurement evidence"
            }
          ],
          ready: false
        } as EnterpriseSnapshot["launchReadiness"],
        planLimitEvents: [{ id: "capacity", status: "blocked" }] as EnterpriseSnapshot["planLimitEvents"],
        policyViolations: [
          { id: "policy", severity: "critical", status: "open" }
        ] as EnterpriseSnapshot["policyViolations"],
        rosterImportIssueQueue: [
          { id: "roster", issue: { level: "error" }, status: "open" }
        ] as EnterpriseSnapshot["rosterImportIssueQueue"],
        teachers: [
          { id: "teacher_1", status: "invited" },
          { id: "teacher_2", status: "suspended" }
        ] as EnterpriseSnapshot["teachers"],
        tenant: {
          billingEmail: "",
          billingStatus: "past_due",
          renewalAt: "2026-07-01T12:00:00.000Z"
        } as EnterpriseSnapshot["tenant"],
        tenantHealth: undefined as unknown as EnterpriseSnapshot["tenantHealth"]
      })
    );

    expect(health).toMatchObject({
      daysToRenewal: 17,
      reviewedAt: undefined,
      reviewedByName: undefined,
      score: 0,
      status: "critical"
    });
    expect(health.signals.map((signal) => [signal.id, signal.status, signal.scoreImpact])).toEqual([
      ["usage_activity", "watch", -8],
      ["teacher_activation", "watch", -10],
      ["billing_status", "risk", -18],
      ["launch_readiness", "risk", -16],
      ["operational_risk", "risk", -24],
      ["success_plan", "risk", -10],
      ["renewal_window", "watch", -12]
    ]);
    expect(health.signals.find((signal) => signal.id === "launch_readiness")?.evidence).toBe(
      "SSO readiness, Procurement evidence"
    );
    expect(health.recommendedActions).toEqual([
      "Usage is still light for an enterprise rollout.",
      "Too many staff seats are still invited or inactive.",
      "Billing is past due.",
      "2 launch blocker(s) remain.",
      "Open policy, roster, or capacity issues need admin action."
    ]);
  });
});
