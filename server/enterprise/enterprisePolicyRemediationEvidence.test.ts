import { describe, expect, it } from "vitest";
import { enterpriseSnapshot } from "../../src/features/enterprise/mockEnterpriseData";
import type {
  AuditLogEntry,
  EnterpriseSnapshot,
  LaunchWorkOrder,
  PolicyViolation
} from "../../src/features/enterprise/types";
import { buildPolicyRemediationEvidence } from "./enterprisePolicyRemediationEvidence";

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function snapshotFixture(): EnterpriseSnapshot {
  return clone(enterpriseSnapshot);
}

function policyViolation(input: Partial<PolicyViolation> & Pick<PolicyViolation, "id" | "status" | "severity">): PolicyViolation {
  return {
    tenantId: enterpriseSnapshot.tenant.id,
    decisionId: `decision_${input.id}`,
    action: "resource.generate",
    actorId: "user_001",
    actorName: "Unit Test Admin",
    entityType: "resource",
    entityId: `resource_${input.id}`,
    reasons: [`Reason for ${input.id}`],
    createdAt: input.createdAt ?? "2026-06-14T00:00:00.000Z",
    ...input
  };
}

function workOrder(input: Partial<LaunchWorkOrder> & Pick<LaunchWorkOrder, "id" | "sourcePolicyViolationId" | "status">): LaunchWorkOrder {
  return {
    tenantId: enterpriseSnapshot.tenant.id,
    organizationUnitId: "org_unit_northview",
    organizationUnitName: "Northview",
    category: "policy_remediation",
    title: `Work order ${input.id}`,
    description: "Resolve policy violation.",
    priority: "high",
    dueAt: "2026-06-20T00:00:00.000Z",
    createdAt: "2026-06-14T00:00:00.000Z",
    ...input
  };
}

function auditEntry(input: Partial<AuditLogEntry> & Pick<AuditLogEntry, "id" | "action">): AuditLogEntry {
  return {
    tenantId: enterpriseSnapshot.tenant.id,
    actorId: "user_001",
    actorName: "Unit Test Admin",
    actorRoles: ["owner"],
    entityType: "policy_violation",
    createdAt: "2026-06-14T00:00:00.000Z",
    ...input
  };
}

describe("enterprise policy remediation evidence", () => {
  it("links policy violations to work orders and audit evidence", () => {
    const snapshot = {
      ...snapshotFixture(),
      policyViolations: [
        policyViolation({
          id: "violation_open",
          severity: "critical",
          status: "open"
        }),
        policyViolation({
          id: "violation_resolved",
          resolvedAt: "2026-06-15T00:00:00.000Z",
          resolvedBy: "Unit Test Admin",
          resolutionNote: "Fixed.",
          severity: "warning",
          status: "resolved"
        })
      ],
      launchWorkOrders: [
        workOrder({
          id: "work_open",
          ownerName: "Launch Owner",
          sourcePolicyViolationId: "violation_open",
          status: "in_progress"
        }),
        workOrder({
          completedAt: "2026-06-15T00:00:00.000Z",
          id: "work_done",
          sourcePolicyViolationId: "violation_resolved",
          status: "completed"
        })
      ]
    };
    const evidence = buildPolicyRemediationEvidence(snapshot, [
      auditEntry({
        id: "audit_work_open",
        action: "launch.work_order.created",
        metadata: { sourcePolicyViolationId: "violation_open" }
      }),
      auditEntry({
        id: "audit_resolved",
        action: "policy.violation.resolved",
        entityId: "violation_resolved",
        createdAt: "2026-06-15T00:01:00.000Z"
      })
    ]);

    expect(evidence.openViolations).toBe(1);
    expect(evidence.criticalOpenViolations).toBe(1);
    expect(evidence.resolvedViolations).toBe(1);
    expect(evidence.activeWorkOrders).toBe(1);
    expect(evidence.completedWorkOrders).toBe(1);
    expect(evidence.unresolvedWithoutWorkOrder).toBe(0);
    expect(evidence.latestResolutionAt).toBe("2026-06-15T00:00:00.000Z");
    expect(evidence.items[0]).toMatchObject({
      violationId: "violation_open",
      workOrderId: "work_open",
      workOrderAuditId: "audit_work_open"
    });
    expect(evidence.items[1]).toMatchObject({
      resolutionAuditId: "audit_resolved",
      violationId: "violation_resolved",
      workOrderId: "work_done"
    });
  });
});
