import { describe, expect, it } from "vitest";
import {
  aiBudgetLimitFromRows,
  aiBudgetPolicyNumber,
  assertAiBudgetCommitRecorded,
  buildAiBudgetSummary,
  decimalCents
} from "./aiBudgetPrimitives";

describe("Worker AI budget primitives", () => {
  it("normalizes decimal cents without accepting non-finite values", () => {
    expect(decimalCents(12.5)).toBe(12.5);
    expect(decimalCents("12.5000")).toBe(12.5);
    expect(decimalCents(null)).toBeUndefined();
    expect(decimalCents("")).toBeUndefined();
    expect(decimalCents(Number.NaN)).toBeUndefined();
    expect(decimalCents(Number.POSITIVE_INFINITY)).toBeUndefined();
  });

  it("enforces PostgreSQL NUMERIC(12,4) budget cost policy storage", () => {
    expect(aiBudgetPolicyNumber({ estimatedCostCents: "12.5000" }, "estimatedCostCents")).toBe(
      12.5
    );
    expect(aiBudgetPolicyNumber({ estimatedCostCents: 0 }, "estimatedCostCents")).toBe(0);
    expect(aiBudgetPolicyNumber({}, "estimatedCostCents")).toBeUndefined();
    expect(() => aiBudgetPolicyNumber({ estimatedCostCents: "1e5" }, "estimatedCostCents")).toThrow(
      "invalid_ai_budget_cost_policy"
    );
    expect(() => aiBudgetPolicyNumber({ estimatedCostCents: "12.12345" }, "estimatedCostCents")).toThrow(
      "invalid_ai_budget_cost_policy"
    );
    expect(() => aiBudgetPolicyNumber({ estimatedCostCents: -1 }, "estimatedCostCents")).toThrow(
      "invalid_ai_budget_cost_policy"
    );
    expect(() => aiBudgetPolicyNumber({ estimatedCostCents: 100_000_000 }, "estimatedCostCents")).toThrow(
      "invalid_ai_budget_cost_policy"
    );
  });

  it("uses the strongest approved-model tenant budget limit across policy rows", () => {
    expect(aiBudgetLimitFromRows([
      {
        cost_policy: {
          monthlyBudgetCents: "2500.0000"
        }
      },
      {
        cost_policy: {
          tenantMonthlyBudgetCents: 3000
        }
      },
      {
        cost_policy: {
          ignored: true
        }
      }
    ])).toBe(3000);
    expect(aiBudgetLimitFromRows([{ cost_policy: { ignored: true } }])).toBeUndefined();
  });

  it("builds bounded budget summaries from committed and reserved usage", () => {
    expect(buildAiBudgetSummary({
      costPolicyRows: [
        {
          cost_policy: {
            tenantMonthlyBudgetCents: 3000
          }
        }
      ],
      period: {
        end: "2026-07-01",
        start: "2026-06-01"
      },
      usageRows: [
        {
          reserved_cents: "300.2500",
          used_cents: "1250.5000"
        }
      ]
    })).toEqual({
      budgetAvailableCents: 1449.25,
      budgetLimitCents: 3000,
      budgetReservedCents: 300.25,
      budgetUsedCents: 1250.5,
      periodEnd: "2026-07-01",
      periodStart: "2026-06-01"
    });
    expect(buildAiBudgetSummary({
      costPolicyRows: [],
      period: {
        end: "2026-07-01",
        start: "2026-06-01"
      },
      usageRows: []
    })).toEqual({
      budgetAvailableCents: undefined,
      budgetLimitCents: undefined,
      budgetReservedCents: 0,
      budgetUsedCents: 0,
      periodEnd: "2026-07-01",
      periodStart: "2026-06-01"
    });
  });

  it("fails closed when a budget commit update returns no guarded row", () => {
    expect(() => assertAiBudgetCommitRecorded({ rows: [{ id: "budget_001" }] })).not.toThrow();
    expect(() => assertAiBudgetCommitRecorded({ rows: [] })).toThrow(
      "ai_budget_commit_exceeds_reserved_amount"
    );
    expect(() =>
      assertAiBudgetCommitRecorded(
        { rows: [] },
        (status, code) => new Error(`${status}:${code}`)
      )
    ).toThrow("409:ai_budget_commit_exceeds_reserved_amount");
  });
});
