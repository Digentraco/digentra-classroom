import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type {
  EnterpriseSnapshot,
  EnterpriseSupportCase
} from "../../src/features/enterprise/types";
import {
  buildEnterpriseSupportSlaSummary,
  normalizeEnterpriseSupportCases,
  supportCasePriorityScore,
  supportCaseSlaStatus
} from "./enterpriseSupportSla";

const now = new Date("2026-06-14T12:00:00.000Z");

function supportCase(overrides: Partial<EnterpriseSupportCase>): EnterpriseSupportCase {
  return {
    category: "technical",
    channel: "admin_portal",
    createdAt: "2026-06-14T00:00:00.000Z",
    description: "Unit test support case.",
    evidence: [],
    firstResponseDueAt: "2026-06-14T18:00:00.000Z",
    id: "case_unit",
    ownerRole: "school_admin",
    priority: "p3",
    requesterName: "Teacher One",
    requesterRole: "teacher",
    resolutionDueAt: "2026-06-15T12:00:00.000Z",
    status: "open",
    tenantId: "tenant_unit",
    title: "Unit support case",
    ...overrides
  };
}

function snapshot(cases: EnterpriseSupportCase[]): EnterpriseSnapshot {
  return {
    supportCases: cases,
    tenant: { id: "tenant_unit" }
  } as EnterpriseSnapshot;
}

describe("enterprise support SLA", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(now);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("classifies support SLA status using first response before first contact and resolution after response", () => {
    expect(
      supportCaseSlaStatus(
        supportCase({
          firstResponseDueAt: "2026-06-14T11:00:00.000Z",
          resolutionDueAt: "2026-06-15T12:00:00.000Z"
        })
      )
    ).toBe("breached");
    expect(
      supportCaseSlaStatus(
        supportCase({
          firstRespondedAt: "2026-06-14T01:00:00.000Z",
          firstResponseDueAt: "2026-06-14T02:00:00.000Z",
          resolutionDueAt: "2026-06-14T20:00:00.000Z"
        })
      )
    ).toBe("due_soon");
    expect(supportCaseSlaStatus(supportCase({ status: "resolved" }))).toBe("resolved");
    expect(supportCaseSlaStatus(supportCase({ resolutionDueAt: "2026-06-20T12:00:00.000Z" }))).toBe(
      "due_soon"
    );
  });

  it("normalizes defaults, escalation levels, and support priority scores", () => {
    const [normalized] = normalizeEnterpriseSupportCases(
      [
        {
          ...supportCase({
            action: undefined,
            category: undefined as unknown as EnterpriseSupportCase["category"],
            channel: undefined as unknown as EnterpriseSupportCase["channel"],
            escalationLevel: 1.7,
            evidence: undefined as unknown as string[],
            priority: undefined as unknown as EnterpriseSupportCase["priority"],
            status: undefined as unknown as EnterpriseSupportCase["status"],
            tenantId: undefined as unknown as string
          })
        }
      ],
      "tenant_normalized"
    );

    expect(supportCasePriorityScore("p1")).toBeGreaterThan(supportCasePriorityScore("p2"));
    expect(supportCasePriorityScore("p2")).toBeGreaterThan(supportCasePriorityScore("p3"));
    expect(normalized).toMatchObject({
      category: "technical",
      channel: "admin_portal",
      escalationLevel: 2,
      evidence: [],
      priority: "p3",
      requesterRole: "teacher",
      slaStatus: "due_soon",
      status: "open",
      tenantId: "tenant_normalized"
    });
    expect(normalized.action).toBe("Confirm owner response before the support SLA expires.");
  });

  it("summarizes support readiness, first response averages, active counts, and actions", () => {
    const summary = buildEnterpriseSupportSlaSummary(
      snapshot([
        supportCase({
          createdAt: "2026-06-14T09:00:00.000Z",
          firstResponseDueAt: "2026-06-14T10:00:00.000Z",
          id: "p1_breached",
          priority: "p1",
          resolutionDueAt: "2026-06-14T11:00:00.000Z"
        }),
        supportCase({
          createdAt: "2026-06-14T08:00:00.000Z",
          firstRespondedAt: "2026-06-14T08:30:00.000Z",
          id: "p2_due_soon",
          priority: "p2",
          resolutionDueAt: "2026-06-14T20:00:00.000Z"
        }),
        supportCase({
          createdAt: "2026-06-13T09:00:00.000Z",
          firstRespondedAt: "2026-06-13T10:00:00.000Z",
          id: "resolved",
          priority: "p3",
          status: "resolved"
        })
      ])
    );

    expect(summary).toMatchObject({
      active: 2,
      averageFirstResponseMinutes: 45,
      breached: 1,
      casesTotal: 3,
      dueSoon: 1,
      latestCaseAt: "2026-06-14T09:00:00.000Z",
      p1: 1,
      p2: 1,
      resolved: 1,
      status: "blocked",
      tenantId: "tenant_unit"
    });
    expect(summary.cases.map((caseItem) => caseItem.id)).toEqual([
      "p1_breached",
      "p2_due_soon",
      "resolved"
    ]);
    expect(summary.recommendedActions).toEqual([
      "Escalate breached support cases and attach remediation evidence.",
      "Resolve active P1 support cases before district expansion.",
      "Confirm owners for support cases due within 24 hours.",
      "Review active P2 support cases during launch standup."
    ]);
  });

  it("requires support coverage evidence when no cases exist", () => {
    expect(buildEnterpriseSupportSlaSummary(snapshot([]))).toMatchObject({
      casesTotal: 0,
      recommendedActions: ["Create support coverage evidence before procurement review."],
      status: "needs_attention"
    });
  });
});
