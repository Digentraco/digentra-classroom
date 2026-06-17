import type {
  ApprovalRequest,
  PolicyDecision,
  PolicyViolation
} from "../../src/features/enterprise/types";

export interface NormalizeGovernanceRecordsInput {
  approvals?: ApprovalRequest[];
  fallbackApprovals: ApprovalRequest[];
  policyDecisions?: PolicyDecision[];
  policyViolations?: PolicyViolation[];
  tenantId: string;
}

export interface NormalizedGovernanceRecords {
  approvals: ApprovalRequest[];
  policyDecisions: PolicyDecision[];
  policyViolations: PolicyViolation[];
}

export function normalizeApprovalRequests(
  approvals: ApprovalRequest[] | undefined,
  fallbackApprovals: ApprovalRequest[],
  tenantId: string
): ApprovalRequest[] {
  return (approvals ?? fallbackApprovals).map((approval) => ({
    ...approval,
    tenantId: approval.tenantId ?? tenantId,
    requestType: approval.requestType ?? "resource"
  }));
}

export function normalizePolicyDecisions(
  decisions: PolicyDecision[] | undefined,
  tenantId: string
): PolicyDecision[] {
  return (decisions ?? []).map((decision) => ({
    ...decision,
    tenantId: decision.tenantId ?? tenantId
  }));
}

export function normalizePolicyViolations(
  violations: PolicyViolation[] | undefined,
  tenantId: string
): PolicyViolation[] {
  return (violations ?? []).map((violation) => ({
    ...violation,
    tenantId: violation.tenantId ?? tenantId
  }));
}

export function normalizeEnterpriseGovernanceRecords(
  input: NormalizeGovernanceRecordsInput
): NormalizedGovernanceRecords {
  return {
    approvals: normalizeApprovalRequests(
      input.approvals,
      input.fallbackApprovals,
      input.tenantId
    ),
    policyDecisions: normalizePolicyDecisions(input.policyDecisions, input.tenantId),
    policyViolations: normalizePolicyViolations(input.policyViolations, input.tenantId)
  };
}
