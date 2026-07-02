import { isRecord } from "./requestPrimitives";

export type WorkerAiBudgetSummary = {
  budgetAvailableCents?: number;
  budgetLimitCents?: number;
  budgetReservedCents: number;
  budgetUsedCents: number;
  periodEnd: string;
  periodStart: string;
};

export type WorkerAiBudgetQueryRow = Record<string, unknown>;

const aiCostPolicyDecimalStoragePattern = /^[0-9]+([.][0-9]{1,4})?$/;
const aiCostPolicyMaxCents = 99_999_999.9999;

export function decimalCents(value: unknown): number | undefined {
  if (value === null || value === undefined) {
    return undefined;
  }

  if (typeof value === "number") {
    return Number.isFinite(value) ? value : undefined;
  }

  if (typeof value === "string" && value.trim()) {
    const parsed = Number(value);

    return Number.isFinite(parsed) ? parsed : undefined;
  }

  return undefined;
}

export function aiBudgetPolicyNumber(
  policy: Record<string, unknown>,
  key: string
): number | undefined {
  if (!Object.prototype.hasOwnProperty.call(policy, key)) {
    return undefined;
  }

  const rawValue = policy[key];
  const value = decimalCents(rawValue);

  if (
    value === undefined ||
    value < 0 ||
    value > aiCostPolicyMaxCents ||
    (typeof rawValue === "string" && !aiCostPolicyDecimalStoragePattern.test(rawValue))
  ) {
    throw new Error("invalid_ai_budget_cost_policy");
  }

  return value;
}

export function aiBudgetLimitFromRows(rows: WorkerAiBudgetQueryRow[]): number | undefined {
  const limits = rows
    .flatMap((row) => {
      const policy = isRecord(row.cost_policy) ? row.cost_policy : {};

      return [
        aiBudgetPolicyNumber(policy, "monthlyBudgetCents"),
        aiBudgetPolicyNumber(policy, "tenantMonthlyBudgetCents")
      ];
    })
    .filter((value): value is number => value !== undefined);

  return limits.length ? Math.max(...limits) : undefined;
}

export function buildAiBudgetSummary(input: {
  costPolicyRows: WorkerAiBudgetQueryRow[];
  period: { end: string; start: string };
  usageRows: WorkerAiBudgetQueryRow[];
}): WorkerAiBudgetSummary {
  const usageRow = input.usageRows[0] ?? {};
  const budgetUsedCents = decimalCents(usageRow.used_cents) ?? 0;
  const budgetReservedCents = decimalCents(usageRow.reserved_cents) ?? 0;
  const budgetLimitCents = aiBudgetLimitFromRows(input.costPolicyRows);
  const budgetAvailableCents = budgetLimitCents === undefined
    ? undefined
    : Math.max(budgetLimitCents - budgetUsedCents - budgetReservedCents, 0);

  return {
    budgetAvailableCents,
    budgetLimitCents,
    budgetReservedCents,
    budgetUsedCents,
    periodEnd: input.period.end,
    periodStart: input.period.start
  };
}

export function assertAiBudgetCommitRecorded(
  result: { rows: unknown[] },
  createError: (status: 409, code: string) => Error = (_status, code) => new Error(code)
): void {
  if (!result.rows[0]) {
    throw createError(409, "ai_budget_commit_exceeds_reserved_amount");
  }
}
