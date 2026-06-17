import { describe, expect, it } from "vitest";
import {
  buildPolicyReadinessWorkOrderCompletionInput,
  buildPolicyViolationResolutionInput,
  countOpenPolicyViolations,
  defaultEnterprisePolicyReadinessNote,
  policyReadinessCreatedWorkOrderIds,
  resolvedPolicyReadinessViolationIds,
  selectActivePolicyWorkOrders,
  selectUnresolvedPolicyViolations
} from "./enterprisePolicyReadiness";
import { enterpriseSnapshot } from "./mockEnterpriseData";
import type {
  EnterpriseSnapshot,
  LaunchWorkOrder,
  PolicyViolation
} from "./types";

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
    reasons: ["Assignment delivery requires approval evidence."],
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
    description: "Collect remediation evidence.",
    priority: "urgent",
    status: "open",
    dueAt: "2026-06-16T00:00:00.000Z",
    sourcePolicyViolationId: "violation_policy_unit",
    createdAt: "2026-06-15T00:10:00.000Z",
    ...overrides
  };
}

describe("enterprise policy readiness", () => {
  it("normalizes notes and mutation inputs for policy hardening", () => {
    const note = defaultEnterprisePolicyReadinessNote("Admin Unit");
    const remediationOrder = workOrder({
      id: "work_order_policy_active"
    });

    expect(note).toBe(
      "Policy remediation completed by Admin Unit; violations were reviewed and resolved for procurement evidence."
    );
    expect(buildPolicyReadinessWorkOrderCompletionInput(remediationOrder, note)).toEqual({
      id: "work_order_policy_active",
      note,
      status: "completed"
    });
    expect(buildPolicyViolationResolutionInput(note)).toEqual({
      resolutionNote: note,
      status: "resolved"
    });
  });

  it("selects only active policy work orders and unresolved violations", () => {
    const activeOrder = workOrder({
      id: "work_order_policy_active",
      status: "in_progress"
    });
    const completedOrder = workOrder({
      id: "work_order_policy_done",
      status: "completed"
    });
    const unrelatedOrder = workOrder({
      id: "work_order_unrelated",
      sourcePolicyViolationId: undefined
    });
    const openViolation = policyViolation({
      id: "violation_open",
      status: "open"
    });
    const acknowledgedViolation = policyViolation({
      id: "violation_acknowledged",
      status: "acknowledged"
    });
    const resolvedViolation = policyViolation({
      id: "violation_resolved",
      status: "resolved"
    });

    expect(selectActivePolicyWorkOrders([
      activeOrder,
      completedOrder,
      unrelatedOrder
    ])).toEqual([activeOrder]);
    expect(selectUnresolvedPolicyViolations([
      openViolation,
      acknowledgedViolation,
      resolvedViolation
    ])).toEqual([openViolation, acknowledgedViolation]);
    expect(countOpenPolicyViolations([
      openViolation,
      acknowledgedViolation,
      resolvedViolation
    ])).toBe(2);
  });

  it("returns created and resolved policy readiness ids after final-state verification", () => {
    const createdOrder = workOrder({
      id: "work_order_created",
      sourcePolicyViolationId: "violation_from_work_order"
    });
    const duplicateOrder = workOrder({
      id: "work_order_duplicate",
      sourcePolicyViolationId: "violation_from_work_order"
    });
    const snapshot = {
      ...enterpriseSnapshot,
      policyViolations: [
        policyViolation({
          id: "violation_from_work_order",
          status: "resolved"
        }),
        policyViolation({
          id: "violation_direct",
          status: "resolved"
        }),
        policyViolation({
          id: "violation_still_open",
          status: "open"
        })
      ]
    } satisfies EnterpriseSnapshot;

    expect(policyReadinessCreatedWorkOrderIds({
      workOrders: [createdOrder, duplicateOrder]
    })).toEqual([
      "work_order_created",
      "work_order_duplicate"
    ]);
    expect(resolvedPolicyReadinessViolationIds({
      directlyResolvedViolationIds: [
        "violation_direct",
        "violation_still_open"
      ],
      snapshot,
      workOrders: [createdOrder, duplicateOrder]
    })).toEqual([
      "violation_from_work_order",
      "violation_direct"
    ]);
  });
});
