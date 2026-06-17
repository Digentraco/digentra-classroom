import { describe, expect, it } from "vitest";
import type {
  ApprovalRequest,
  PolicyDecision,
  PolicyViolation
} from "../../src/features/enterprise/types";
import {
  normalizeApprovalRequests,
  normalizeEnterpriseGovernanceRecords,
  normalizePolicyDecisions,
  normalizePolicyViolations
} from "./enterpriseGovernanceRecordNormalization";

function approval(overrides: Partial<ApprovalRequest> = {}): ApprovalRequest {
  return {
    id: "approval_unit",
    requesterName: "Teacher Reviewer",
    resourceType: "worksheet",
    riskFlags: [],
    status: "pending",
    subject: "science",
    submittedAt: "2026-06-15T00:00:00.000Z",
    tenantId: undefined,
    title: "Water Cycle Worksheet",
    ...overrides
  };
}

function decision(overrides: Partial<PolicyDecision> = {}): PolicyDecision {
  return {
    action: "resource.share",
    actorId: "actor_unit",
    actorName: "Unit Admin",
    allowed: true,
    createdAt: "2026-06-15T00:00:00.000Z",
    effect: "allow",
    entityType: "resource",
    id: "decision_unit",
    reasons: [],
    requiresApproval: false,
    ruleIds: [],
    tenantId: undefined as unknown as string,
    ...overrides
  };
}

function violation(overrides: Partial<PolicyViolation> = {}): PolicyViolation {
  return {
    action: "resource.share",
    actorId: "actor_unit",
    actorName: "Unit Admin",
    createdAt: "2026-06-15T00:00:00.000Z",
    decisionId: "decision_unit",
    entityType: "resource",
    id: "violation_unit",
    reasons: ["Policy review needed."],
    severity: "warning",
    status: "open",
    tenantId: undefined as unknown as string,
    ...overrides
  };
}

describe("enterprise governance record normalization", () => {
  it("backfills approval tenant ids and request type defaults", () => {
    expect(normalizeApprovalRequests([approval()], [], "tenant_unit")).toEqual([
      expect.objectContaining({
        requestType: "resource",
        tenantId: "tenant_unit"
      })
    ]);
  });

  it("keeps policy decision and violation records tenant scoped", () => {
    expect(normalizePolicyDecisions([decision()], "tenant_unit")[0]?.tenantId).toBe(
      "tenant_unit"
    );
    expect(normalizePolicyViolations([violation()], "tenant_unit")[0]?.tenantId).toBe(
      "tenant_unit"
    );
  });

  it("uses seed approvals but leaves missing policy ledgers empty", () => {
    const normalized = normalizeEnterpriseGovernanceRecords({
      fallbackApprovals: [approval({ id: "approval_seed" })],
      tenantId: "tenant_unit"
    });

    expect(normalized.approvals).toHaveLength(1);
    expect(normalized.approvals[0]).toMatchObject({
      id: "approval_seed",
      requestType: "resource",
      tenantId: "tenant_unit"
    });
    expect(normalized.policyDecisions).toEqual([]);
    expect(normalized.policyViolations).toEqual([]);
  });
});
