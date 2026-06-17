import { describe, expect, it } from "vitest";
import { buildLocalPolicyRemediationEvidence } from "./enterpriseLocalPolicyRemediation";
import { enterpriseSnapshot } from "./mockEnterpriseData";
import type { AuditLogEntry, EnterpriseSnapshot, LaunchWorkOrder, PolicyViolation } from "./types";

const openViolation: PolicyViolation = {
  id: "violation_policy_open",
  tenantId: "tenant_northview",
  decisionId: "decision_policy_open",
  action: "resource.share",
  severity: "critical",
  status: "open",
  actorId: "user_001",
  actorName: "Mina Patel",
  entityType: "resource",
  entityId: "res_001",
  reasons: ["Resource sharing requires district approval."],
  createdAt: "2026-06-14T09:00:00.000Z"
};

const acknowledgedViolation: PolicyViolation = {
  id: "violation_policy_acknowledged",
  tenantId: "tenant_northview",
  decisionId: "decision_policy_acknowledged",
  action: "source.import",
  severity: "warning",
  status: "acknowledged",
  actorId: "user_002",
  actorName: "Noah Reed",
  entityType: "source",
  entityId: "source_001",
  reasons: ["Imported source requires permission evidence."],
  createdAt: "2026-06-14T10:00:00.000Z",
  acknowledgedAt: "2026-06-14T10:15:00.000Z",
  acknowledgedBy: "Mina Patel"
};

const resolvedViolation: PolicyViolation = {
  id: "violation_policy_resolved",
  tenantId: "tenant_northview",
  decisionId: "decision_policy_resolved",
  action: "assignment.deliver",
  severity: "info",
  status: "resolved",
  actorId: "user_003",
  actorName: "Avery Stone",
  entityType: "assignment",
  entityId: "assignment_001",
  reasons: ["Assignment delivery needed roster verification."],
  createdAt: "2026-06-13T08:00:00.000Z",
  resolvedAt: "2026-06-14T12:00:00.000Z",
  resolvedBy: "Mina Patel",
  resolutionNote: "Roster verification evidence attached."
};

const remediationWorkOrder: LaunchWorkOrder = {
  id: "wo_policy_open",
  tenantId: "tenant_northview",
  organizationUnitId: "org_school_northview_middle",
  organizationUnitName: "Northview Middle School",
  category: "policy_remediation",
  title: "Resolve resource sharing policy violation",
  description: "Collect approval evidence and update the sharing decision.",
  priority: "urgent",
  status: "in_progress",
  ownerUserId: "user_004",
  ownerName: "Iris Chen",
  dueAt: "2026-06-16T17:00:00.000Z",
  sourcePolicyViolationId: openViolation.id,
  createdAt: "2026-06-14T09:10:00.000Z"
};

const completedWorkOrder: LaunchWorkOrder = {
  ...remediationWorkOrder,
  id: "wo_policy_resolved",
  title: "Verify roster remediation",
  priority: "normal",
  status: "completed",
  sourcePolicyViolationId: resolvedViolation.id,
  completedAt: "2026-06-14T12:30:00.000Z"
};

const auditLog: AuditLogEntry[] = [
  {
    id: "audit_work_order_open",
    tenantId: "tenant_northview",
    actorId: "user_001",
    actorName: "Mina Patel",
    actorRoles: ["owner"],
    action: "launch.work_order.created",
    entityType: "launch_work_order",
    entityId: remediationWorkOrder.id,
    createdAt: "2026-06-14T09:11:00.000Z",
    metadata: {
      sourcePolicyViolationId: openViolation.id
    }
  },
  {
    id: "audit_violation_resolved",
    tenantId: "tenant_northview",
    actorId: "user_001",
    actorName: "Mina Patel",
    actorRoles: ["owner"],
    action: "policy.violation.resolved",
    entityType: "policy_violation",
    entityId: resolvedViolation.id,
    createdAt: "2026-06-14T12:05:00.000Z"
  }
];

describe("enterprise local policy remediation evidence", () => {
  it("summarizes policy violations, remediation work orders, and audit evidence", () => {
    const snapshot: EnterpriseSnapshot = {
      ...enterpriseSnapshot,
      policyViolations: [openViolation, acknowledgedViolation, resolvedViolation],
      launchWorkOrders: [remediationWorkOrder, completedWorkOrder]
    };

    const evidence = buildLocalPolicyRemediationEvidence(snapshot, auditLog);

    expect(evidence.openViolations).toBe(2);
    expect(evidence.criticalOpenViolations).toBe(1);
    expect(evidence.resolvedViolations).toBe(1);
    expect(evidence.activeWorkOrders).toBe(1);
    expect(evidence.completedWorkOrders).toBe(1);
    expect(evidence.unresolvedWithoutWorkOrder).toBe(1);
    expect(evidence.latestResolutionAt).toBe(resolvedViolation.resolvedAt);
    expect(evidence.items).toEqual([
      expect.objectContaining({
        violationId: openViolation.id,
        workOrderId: remediationWorkOrder.id,
        workOrderAuditId: "audit_work_order_open"
      }),
      expect.objectContaining({
        violationId: acknowledgedViolation.id,
        workOrderId: undefined
      }),
      expect.objectContaining({
        violationId: resolvedViolation.id,
        workOrderId: completedWorkOrder.id,
        resolutionAuditId: "audit_violation_resolved"
      })
    ]);
  });
});
