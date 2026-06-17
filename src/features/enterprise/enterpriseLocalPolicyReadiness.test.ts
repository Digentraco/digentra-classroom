import { describe, expect, it, vi } from "vitest";
import { runLocalPolicyReadinessHardening } from "./enterpriseLocalPolicyReadiness";
import { enterpriseSnapshot } from "./mockEnterpriseData";
import type {
  EnterpriseProcurementReadinessPacket,
  EnterpriseSnapshot,
  EnterpriseTrustEvidencePacket,
  LaunchWorkOrder,
  PolicyViolation
} from "./types";

function snapshot(overrides: Partial<EnterpriseSnapshot> = {}): EnterpriseSnapshot {
  return {
    ...structuredClone(enterpriseSnapshot),
    ...overrides
  };
}

function policyViolation(overrides: Partial<PolicyViolation>): PolicyViolation {
  return {
    id: "violation_policy_unit",
    tenantId: enterpriseSnapshot.tenant.id,
    decisionId: "decision_policy_unit",
    action: "assignment.deliver",
    severity: "critical",
    status: "open",
    actorId: enterpriseSnapshot.user.id,
    actorName: enterpriseSnapshot.user.name,
    entityType: "assignment",
    entityId: "assignment_unit",
    reasons: ["Assignment delivery requires policy review."],
    createdAt: "2026-06-15T00:00:00.000Z",
    ...overrides
  };
}

function workOrder(overrides: Partial<LaunchWorkOrder>): LaunchWorkOrder {
  return {
    id: "work_order_policy_unit",
    tenantId: enterpriseSnapshot.tenant.id,
    organizationUnitId: "org_school_unit",
    organizationUnitName: "Unit School",
    category: "policy_remediation",
    title: "Resolve policy violation",
    description: "Collect policy remediation evidence.",
    priority: "urgent",
    status: "open",
    dueAt: "2026-06-16T00:00:00.000Z",
    sourcePolicyViolationId: "violation_from_work_order",
    createdAt: "2026-06-15T00:10:00.000Z",
    ...overrides
  };
}

function packets() {
  return {
    procurementReadiness: {
      requiredActions: []
    } as unknown as EnterpriseProcurementReadinessPacket,
    trustEvidence: {
      controls: []
    } as unknown as EnterpriseTrustEvidencePacket
  };
}

describe("enterprise local policy readiness runner", () => {
  it("creates policy work orders, completes active remediation, and resolves remaining violations", async () => {
    const activeWorkOrder = workOrder({
      id: "work_order_policy_created",
      sourcePolicyViolationId: "violation_from_work_order"
    });
    const createdSnapshot = snapshot({
      launchWorkOrders: [activeWorkOrder],
      policyViolations: [
        policyViolation({
          id: "violation_from_work_order",
          status: "open"
        }),
        policyViolation({
          id: "violation_direct",
          status: "acknowledged"
        })
      ]
    });
    const afterWorkOrderCompletion = snapshot({
      launchWorkOrders: [
        {
          ...activeWorkOrder,
          status: "completed"
        }
      ],
      policyViolations: [
        policyViolation({
          id: "violation_from_work_order",
          status: "resolved"
        }),
        policyViolation({
          id: "violation_direct",
          status: "acknowledged"
        })
      ]
    });
    const finalSnapshot = snapshot({
      launchWorkOrders: afterWorkOrderCompletion.launchWorkOrders,
      policyViolations: [
        afterWorkOrderCompletion.policyViolations[0],
        policyViolation({
          id: "violation_direct",
          status: "resolved"
        })
      ]
    });
    const { procurementReadiness, trustEvidence } = packets();
    const createPolicyViolationWorkOrders = vi.fn(async () => ({
      queue: {} as never,
      skippedViolationIds: [],
      snapshot: createdSnapshot,
      workOrders: [activeWorkOrder]
    }));
    const updateLaunchWorkOrder = vi.fn(async () => afterWorkOrderCompletion);
    const updatePolicyViolationStatus = vi.fn(async () => finalSnapshot);

    const result = await runLocalPolicyReadinessHardening({
      actorName: "Reviewer Unit",
      buildProcurementReadiness: () => procurementReadiness,
      buildTrustEvidence: () => trustEvidence,
      createPolicyViolationWorkOrders,
      input: {
        note: "  Policy evidence complete. "
      },
      updateLaunchWorkOrder,
      updatePolicyViolationStatus
    });

    expect(createPolicyViolationWorkOrders).toHaveBeenCalledWith({
      note: "Policy evidence complete."
    });
    expect(updateLaunchWorkOrder).toHaveBeenCalledWith({
      id: "work_order_policy_created",
      note: "Policy evidence complete.",
      status: "completed"
    });
    expect(updatePolicyViolationStatus).toHaveBeenCalledWith(
      "violation_direct",
      {
        resolutionNote: "Policy evidence complete.",
        status: "resolved"
      }
    );
    expect(result).toMatchObject({
      completedWorkOrderIds: ["work_order_policy_created"],
      createdWorkOrderIds: ["work_order_policy_created"],
      openPolicyViolations: 0,
      resolvedViolationIds: [
        "violation_from_work_order",
        "violation_direct"
      ]
    });
    expect(result.procurementReadiness).toBe(procurementReadiness);
    expect(result.trustEvidence).toBe(trustEvidence);
  });

  it("uses the default note when request note is blank", async () => {
    const finalSnapshot = snapshot({
      launchWorkOrders: [],
      policyViolations: []
    });
    const createPolicyViolationWorkOrders = vi.fn(async () => ({
      queue: {} as never,
      skippedViolationIds: [],
      snapshot: finalSnapshot,
      workOrders: []
    }));

    await runLocalPolicyReadinessHardening({
      actorName: "Reviewer Unit",
      buildProcurementReadiness: () => packets().procurementReadiness,
      buildTrustEvidence: () => packets().trustEvidence,
      createPolicyViolationWorkOrders,
      input: {
        note: "   "
      },
      updateLaunchWorkOrder: vi.fn(),
      updatePolicyViolationStatus: vi.fn()
    });

    expect(createPolicyViolationWorkOrders).toHaveBeenCalledWith({
      note: "Policy remediation completed by Reviewer Unit; violations were reviewed and resolved for procurement evidence."
    });
  });
});
