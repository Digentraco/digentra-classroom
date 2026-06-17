import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type {
  CustomerSuccessMilestone,
  CustomerSuccessPlan
} from "../../src/features/enterprise/types";
import { normalizeCustomerSuccessPlan } from "./enterpriseCustomerSuccessPlan";

const now = new Date("2026-06-14T12:00:00.000Z");

function milestone(overrides: Partial<CustomerSuccessMilestone>): CustomerSuccessMilestone {
  return {
    id: "milestone_unit",
    ownerRole: "school_admin",
    status: "in_progress",
    title: "Milestone",
    ...overrides
  };
}

function plan(overrides: Partial<CustomerSuccessPlan>): CustomerSuccessPlan {
  return {
    goals: ["Launch with Grade 4 science teachers"],
    lifecycleStage: "adoption",
    milestones: [milestone({})],
    ownerName: "Aylin Demir",
    tenantId: "tenant_unit",
    updatedAt: "2026-06-10T00:00:00.000Z",
    ...overrides
  };
}

describe("enterprise customer success plan", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(now);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("normalizes tenant ownership and milestone defaults", () => {
    const normalized = normalizeCustomerSuccessPlan(
      plan({
        goals: [],
        milestones: [
          milestone({
            completedAt: "2026-06-11T00:00:00.000Z",
            status: undefined as unknown as CustomerSuccessMilestone["status"],
            updatedAt: undefined
          })
        ],
        tenantId: undefined as unknown as string
      }),
      "tenant_normalized"
    );

    expect(normalized).toMatchObject({
      lifecycleStage: "adoption",
      ownerName: "Aylin Demir",
      tenantId: "tenant_normalized",
      updatedAt: "2026-06-10T00:00:00.000Z"
    });
    expect(normalized.goals.length).toBeGreaterThan(0);
    expect(normalized.milestones[0]).toMatchObject({
      status: "not_started",
      updatedAt: "2026-06-11T00:00:00.000Z"
    });
  });

  it("falls back to seeded plan and preserves explicit plan goals and timestamps", () => {
    const fallback = normalizeCustomerSuccessPlan(undefined, "tenant_fallback");
    const explicit = normalizeCustomerSuccessPlan(
      plan({
        goals: ["Renewal evidence complete"],
        milestones: [milestone({ status: "completed", updatedAt: "2026-06-12T00:00:00.000Z" })],
        updatedAt: ""
      }),
      "tenant_override"
    );

    expect(fallback.tenantId).toBe("tenant_fallback");
    expect(fallback.goals.length).toBeGreaterThan(0);
    expect(fallback.milestones.length).toBeGreaterThan(0);
    expect(explicit.goals).toEqual(["Renewal evidence complete"]);
    expect(explicit.updatedAt).toBe(fallback.updatedAt);
    expect(explicit.milestones[0]).toMatchObject({
      status: "completed",
      updatedAt: "2026-06-12T00:00:00.000Z"
    });
  });
});
