import { enterpriseSnapshot } from "../../src/features/enterprise/mockEnterpriseData";
import type { CustomerSuccessPlan } from "../../src/features/enterprise/types";

export function normalizeCustomerSuccessPlan(
  plan: CustomerSuccessPlan | undefined,
  tenantId = enterpriseSnapshot.tenant.id
): CustomerSuccessPlan {
  const fallback = enterpriseSnapshot.customerSuccessPlan;

  return {
    ...fallback,
    ...plan,
    tenantId: plan?.tenantId ?? tenantId,
    goals: plan?.goals?.length ? plan.goals : fallback.goals,
    milestones: (plan?.milestones?.length ? plan.milestones : fallback.milestones).map((milestone) => ({
      ...milestone,
      status: milestone.status ?? "not_started",
      updatedAt: milestone.updatedAt ?? milestone.completedAt
    })),
    updatedAt: plan?.updatedAt || fallback.updatedAt || new Date().toISOString()
  };
}
