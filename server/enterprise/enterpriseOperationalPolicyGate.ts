import type {
  PolicyAction,
  PolicyDecision,
  PolicyViolation
} from "../../src/features/enterprise/types";
import { EnterpriseRepositoryError } from "./enterpriseErrors";

export interface OperationalPolicyGateInput {
  actions: PolicyAction[];
  entityType?: PolicyViolation["entityType"];
  entityId?: string;
  label: string;
}

export function assertPolicyAllowed(decision: PolicyDecision, status = 409): void {
  if (decision.allowed) {
    return;
  }

  throw new EnterpriseRepositoryError(status, decision.reasons.join(" "));
}

function uniquePolicyGateItems(items: string[]): string[] {
  return Array.from(new Set(items.filter((item) => item.trim().length > 0)));
}

function policyViolationSummary(violation: PolicyViolation): string {
  return `${violation.action}: ${violation.reasons[0] ?? "Policy violation requires review."}`;
}

function openOperationalPolicyGateViolations(
  snapshot: { policyViolations: PolicyViolation[] },
  input: OperationalPolicyGateInput
): PolicyViolation[] {
  const actionSet = new Set(input.actions);

  return snapshot.policyViolations.filter((violation) => {
    if (violation.status !== "open") {
      return false;
    }

    const matchesAction = actionSet.has(violation.action);
    const matchesEntity =
      Boolean(input.entityId) &&
      violation.entityId === input.entityId &&
      (!input.entityType || violation.entityType === input.entityType);
    const tenantCritical = violation.severity === "critical";

    return tenantCritical || matchesAction || matchesEntity;
  });
}

export function assertOperationalPolicyGateClear(
  snapshot: { policyViolations: PolicyViolation[] },
  input: OperationalPolicyGateInput
): PolicyViolation[] {
  const violations = openOperationalPolicyGateViolations(snapshot, input);

  if (!violations.length) {
    return violations;
  }

  const blockers = uniquePolicyGateItems(violations.map(policyViolationSummary));
  throw new EnterpriseRepositoryError(
    409,
    `Compliance gate blocked ${input.label}: ${blockers.slice(0, 3).join(" ")} Resolve or acknowledge policy violations before continuing.`
  );
}
