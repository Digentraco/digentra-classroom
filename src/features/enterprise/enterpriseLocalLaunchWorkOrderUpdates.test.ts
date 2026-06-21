import { describe, expect, it } from "vitest";
import { enterpriseSnapshot } from "./mockEnterpriseData";
import { runLocalLaunchWorkOrderUpdate } from "./enterpriseLocalLaunchWorkOrderUpdates";
import {
  AuditLogEntry,
  EnterpriseSnapshot,
  LaunchWorkOrder,
  PolicyViolation
} from "./types";

const now = "2026-06-16T12:00:00.000Z";

function snapshot(): EnterpriseSnapshot {
  return structuredClone(enterpriseSnapshot);
}

function auditEntry(
  action: AuditLogEntry["action"],
  entityType: AuditLogEntry["entityType"],
  entityId?: string,
  metadata?: AuditLogEntry["metadata"]
): AuditLogEntry {
  return {
    id: `audit_${action}_${entityId ?? "none"}`,
    tenantId: enterpriseSnapshot.tenant.id,
    actorId: enterpriseSnapshot.user.id,
    actorName: enterpriseSnapshot.user.name,
    actorRoles: enterpriseSnapshot.user.roles,
    action,
    entityType,
    entityId,
    createdAt: now,
    metadata
  };
}

function policyViolation(): PolicyViolation {
  return {
    id: "policy_violation_template_publish_001",
    tenantId: enterpriseSnapshot.tenant.id,
    decisionId: "policy_decision_template_publish_001",
    action: "template.publish",
    severity: "critical",
    status: "open",
    actorId: enterpriseSnapshot.user.id,
    actorName: enterpriseSnapshot.user.name,
    entityType: "template",
    entityId: "template_001",
    reasons: ["Template publishing requires approval evidence before launch."],
    createdAt: "2026-06-15T10:00:00.000Z"
  };
}

function policyWorkOrder(): LaunchWorkOrder {
  return {
    id: "launch_work_order_policy_template_publish_001",
    tenantId: enterpriseSnapshot.tenant.id,
    organizationUnitId: "org_district_northview",
    organizationUnitName: "Northview District",
    category: "policy_remediation",
    title: "Remediate template publishing policy violation",
    description: "Attach approval evidence before district launch.",
    priority: "urgent",
    status: "open",
    ownerUserId: enterpriseSnapshot.user.id,
    ownerName: enterpriseSnapshot.user.name,
    dueAt: "2026-06-17T12:00:00.000Z",
    sourcePolicyViolationId: "policy_violation_template_publish_001",
    createdAt: "2026-06-15T10:05:00.000Z",
    updatedAt: "2026-06-15T10:05:00.000Z"
  };
}

describe("enterprise local launch work order updates", () => {
  it("rejects no-op updates without creating local audit evidence", () => {
    const createAuditLogEntry = () => {
      throw new Error("No-op launch work-order updates must not create audit evidence.");
    };

    for (const input of [
      { id: "launch_work_order_review_triage_001" },
      { id: "launch_work_order_review_triage_001", note: "Reviewed without state change." },
      { id: "launch_work_order_review_triage_001", ownerName: "Named but no owner id" }
    ]) {
      expect(() =>
        runLocalLaunchWorkOrderUpdate({
          input,
          snapshot: snapshot(),
          auditLog: [],
          now,
          createAuditLogEntry
        })
      ).toThrow("Launch work-order updates require status, priority, owner, or due date change.");
    }
  });

  it("escalates newly blocked work orders with notification and audit evidence", () => {
    const result = runLocalLaunchWorkOrderUpdate({
      input: {
        id: "launch_work_order_review_triage_001",
        status: "blocked",
        note: "Curriculum review evidence is still missing."
      },
      snapshot: snapshot(),
      auditLog: [],
      now,
      createAuditLogEntry: auditEntry
    });
    const workOrder = result.snapshot.launchWorkOrders.find(
      (item) => item.id === "launch_work_order_review_triage_001"
    );
    const notification = result.snapshot.adminNotifications[0];

    expect(workOrder).toMatchObject({
      status: "blocked",
      escalationLevel: 1,
      updatedAt: now,
      completedAt: undefined
    });
    expect(workOrder?.escalationHistory?.[0]).toMatchObject({
      level: 1,
      actorId: enterpriseSnapshot.user.id,
      actorName: enterpriseSnapshot.user.name,
      reason: "Curriculum review evidence is still missing.",
      notificationId: notification.id,
      createdAt: now
    });
    expect(notification).toMatchObject({
      category: "launch_readiness",
      severity: "critical",
      title: "Launch work order blocked: Triage overdue curriculum launch reviews",
      entityType: "launch_work_order",
      entityId: "launch_work_order_review_triage_001"
    });
    expect(result.auditLog[0]).toMatchObject({
      action: "launch.work_order.updated",
      entityId: "launch_work_order_review_triage_001",
      metadata: {
        previousStatus: "open",
        status: "blocked",
        note: "Curriculum review evidence is still missing.",
        escalationNotificationId: notification.id,
        escalationLevel: 1
      }
    });
  });

  it("reassigns scoped owners and records assignment history", () => {
    const result = runLocalLaunchWorkOrderUpdate({
      input: {
        id: "launch_work_order_capacity_middle_001",
        ownerUserId: "teacher_002",
        ownerName: "Ignored Client Name",
        priority: "urgent",
        dueAt: "2026-06-18T12:00:00.000Z",
        note: "Middle school launch owner confirmed."
      },
      snapshot: snapshot(),
      auditLog: [],
      now,
      createAuditLogEntry: auditEntry
    });
    const workOrder = result.snapshot.launchWorkOrders.find(
      (item) => item.id === "launch_work_order_capacity_middle_001"
    );

    expect(workOrder).toMatchObject({
      ownerUserId: "teacher_002",
      ownerName: "Marcus Hill",
      priority: "urgent",
      dueAt: "2026-06-18T12:00:00.000Z",
      updatedAt: now
    });
    expect(workOrder?.assignmentHistory?.[0]).toMatchObject({
      actorId: enterpriseSnapshot.user.id,
      previousOwnerUserId: enterpriseSnapshot.user.id,
      previousOwnerName: enterpriseSnapshot.user.name,
      nextOwnerUserId: "teacher_002",
      nextOwnerName: "Marcus Hill",
      note: "Middle school launch owner confirmed.",
      createdAt: now
    });
    expect(result.auditLog[0]).toMatchObject({
      metadata: {
        priority: "urgent",
        ownerName: "Marcus Hill",
        dueAt: "2026-06-18T12:00:00.000Z"
      }
    });
  });

  it("requires completion notes for policy remediation and resolves linked violations", () => {
    const policySnapshot = {
      ...snapshot(),
      policyViolations: [policyViolation()],
      launchWorkOrders: [policyWorkOrder(), ...enterpriseSnapshot.launchWorkOrders]
    };

    expect(() =>
      runLocalLaunchWorkOrderUpdate({
        input: {
          id: "launch_work_order_policy_template_publish_001",
          status: "completed"
        },
        snapshot: policySnapshot,
        auditLog: [],
        now,
        createAuditLogEntry: auditEntry
      })
    ).toThrow("Policy remediation work orders require a completion note before resolving the linked violation.");

    const result = runLocalLaunchWorkOrderUpdate({
      input: {
        id: "launch_work_order_policy_template_publish_001",
        status: "completed",
        note: "Approval evidence attached and reviewed."
      },
      snapshot: policySnapshot,
      auditLog: [],
      now,
      createAuditLogEntry: auditEntry
    });
    const workOrder = result.snapshot.launchWorkOrders.find(
      (item) => item.id === "launch_work_order_policy_template_publish_001"
    );
    const violation = result.snapshot.policyViolations.find(
      (item) => item.id === "policy_violation_template_publish_001"
    );

    expect(workOrder).toMatchObject({
      status: "completed",
      completedAt: now,
      updatedAt: now
    });
    expect(violation).toMatchObject({
      status: "resolved",
      resolvedAt: now,
      resolvedBy: enterpriseSnapshot.user.name,
      resolutionNote:
        "Approval evidence attached and reviewed. Remediated through work order launch_work_order_policy_template_publish_001."
    });
    expect(result.auditLog.map((entry) => entry.action).slice(0, 2)).toEqual([
      "launch.work_order.updated",
      "policy.violation.resolved"
    ]);
    expect(result.auditLog[0]).toMatchObject({
      metadata: {
        policyViolationResolved: true,
        sourcePolicyViolationId: "policy_violation_template_publish_001"
      }
    });
  });
});
