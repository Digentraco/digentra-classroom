import type {
  EnterpriseSnapshot,
  PolicyAction,
  PolicyViolation
} from "./types";

export interface OperationalPolicyGateInput {
  actions: PolicyAction[];
  entityType?: PolicyViolation["entityType"];
  entityId?: string;
  label?: string;
}

export interface OperationalPolicyGateResult {
  blocked: boolean;
  violations: PolicyViolation[];
  blockers: string[];
  summary: string;
}

function uniqueItems(items: string[]): string[] {
  return Array.from(new Set(items.filter((item) => item.trim().length > 0)));
}

function violationLabel(violation: PolicyViolation): string {
  const reason = violation.reasons[0] ?? "Policy violation requires review.";
  return `${violation.action}: ${reason}`;
}

export function evaluateOperationalPolicyGate(
  snapshot: EnterpriseSnapshot,
  input: OperationalPolicyGateInput
): OperationalPolicyGateResult {
  const actionSet = new Set(input.actions);
  const openViolations = snapshot.policyViolations.filter(
    (violation) => violation.status === "open"
  );
  const matchingViolations = openViolations.filter((violation) => {
    const matchesAction = actionSet.has(violation.action);
    const matchesEntity =
      Boolean(input.entityId) &&
      violation.entityId === input.entityId &&
      (!input.entityType || violation.entityType === input.entityType);
    const tenantCritical = violation.severity === "critical";

    return tenantCritical || matchesAction || matchesEntity;
  });
  const blockers = uniqueItems(matchingViolations.map(violationLabel));
  const label = input.label ?? "operation";
  const summary = blockers.length
    ? `Compliance gate blocked ${label}: ${blockers.slice(0, 3).join(" ")}`
    : "Compliance gate clear.";

  return {
    blocked: blockers.length > 0,
    violations: matchingViolations,
    blockers,
    summary
  };
}
