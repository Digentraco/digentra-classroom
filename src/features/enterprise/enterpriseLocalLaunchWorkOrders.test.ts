import { describe, expect, it } from "vitest";
import {
  buildLocalLaunchApprovalRequirementWorkOrder,
  buildLocalLaunchSlaMonitorDigest,
  buildLocalLaunchWorkOrderForUnitAction,
  buildLocalLaunchWorkOrderQueueSummary,
  buildLocalPolicyViolationWorkOrder,
  localLaunchWorkOrderSlaState,
  runLocalLaunchApprovalWorkOrderCreation,
  runLocalLaunchSlaMonitor,
  runLocalLaunchSlaMonitorDigestRecord,
  runLocalLaunchWorkOrderSlaReview,
  runLocalPolicyViolationWorkOrderCreation
} from "./enterpriseLocalLaunchWorkOrders";
import { enterpriseSnapshot } from "./mockEnterpriseData";
import type {
  AuditLogEntry,
  EnterpriseSnapshot,
  LaunchApprovalGateRequirement,
  LaunchEvidencePacket,
  LaunchWorkOrder
} from "./types";

const now = "2026-06-15T10:00:00.000Z";

function cloneEnterpriseSnapshot(): EnterpriseSnapshot {
  return JSON.parse(JSON.stringify(enterpriseSnapshot)) as EnterpriseSnapshot;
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

function workOrder(overrides: Partial<LaunchWorkOrder>): LaunchWorkOrder {
  return {
    id: "wo_default",
    tenantId: "tenant_northview",
    organizationUnitId: "org_district_northview",
    organizationUnitName: "Northview District",
    category: "unit_activation",
    title: "Default launch work order",
    description: "Default launch work order description.",
    priority: "normal",
    status: "open",
    dueAt: "2026-06-15T12:00:00.000Z",
    assignmentHistory: [],
    escalationLevel: 0,
    escalationHistory: [],
    slaStatus: "on_track",
    slaEvents: [],
    createdAt: "2026-06-14T12:00:00.000Z",
    updatedAt: "2026-06-14T12:00:00.000Z",
    ...overrides
  };
}

describe("enterprise local launch work orders", () => {
  it("summarizes SLA state and monitor digest from a snapshot", () => {
    const snapshot = {
      ...cloneEnterpriseSnapshot(),
      launchOperationsPolicy: {
        ...enterpriseSnapshot.launchOperationsPolicy,
        dueSoonHours: 2,
        escalateOverdueHours: 24
      },
      launchWorkOrders: [
        workOrder({
          id: "wo_due_soon",
          title: "Due soon launch owner confirmation",
          priority: "urgent",
          ownerUserId: enterpriseSnapshot.user.id,
          dueAt: "2026-06-15T13:00:00.000Z"
        }),
        workOrder({
          id: "wo_breached",
          title: "Breached evidence handoff",
          category: "evidence_handoff",
          priority: "high",
          dueAt: "2026-06-14T00:00:00.000Z"
        }),
        workOrder({
          id: "wo_completed",
          title: "Completed activation",
          status: "completed",
          completedAt: "2026-06-14T10:00:00.000Z"
        })
      ]
    };
    const now = new Date("2026-06-15T12:00:00.000Z").getTime();
    const queue = buildLocalLaunchWorkOrderQueueSummary(
      snapshot,
      now,
      "2026-06-15T12:00:00.000Z"
    );
    const digest = buildLocalLaunchSlaMonitorDigest(snapshot, {
      trigger: "manual",
      status: "completed",
      policy: snapshot.launchOperationsPolicy,
      queue,
      eventsCreated: 2,
      notificationsCreated: 1,
      escalated: 1,
      createdAt: "2026-06-15T12:00:00.000Z"
    });
    const skippedDigest = buildLocalLaunchSlaMonitorDigest(snapshot, {
      trigger: "scheduled",
      status: "skipped",
      policy: snapshot.launchOperationsPolicy,
      queue,
      eventsCreated: 0,
      notificationsCreated: 0,
      escalated: 0,
      createdAt: "2026-06-15T12:00:00.000Z"
    });
    const failedDigest = buildLocalLaunchSlaMonitorDigest(snapshot, {
      trigger: "scheduled",
      status: "failed",
      policy: snapshot.launchOperationsPolicy,
      queue,
      eventsCreated: 0,
      notificationsCreated: 0,
      escalated: 0,
      createdAt: "2026-06-15T12:00:00.000Z"
    });

    expect(localLaunchWorkOrderSlaState(snapshot.launchWorkOrders[0], now, 2, 24).eventType).toBe(
      "due_soon"
    );
    expect(localLaunchWorkOrderSlaState(snapshot.launchWorkOrders[1], now, 2, 24).status).toBe(
      "breached"
    );
    expect(queue).toEqual(
      expect.objectContaining({
        tenantId: snapshot.tenant.id,
        generatedAt: "2026-06-15T12:00:00.000Z",
        total: 3,
        open: 2,
        completed: 1,
        overdue: 1,
        dueSoon: 1,
        breached: 1,
        urgent: 1,
        unassigned: 1,
        assignedToMe: 1,
        slaReviewRecommended: true
      })
    );
    expect(queue.workOrders.map((item) => item.id)).toEqual([
      "wo_due_soon",
      "wo_breached",
      "wo_completed"
    ]);
    expect(digest.workOrderIds).toEqual(["wo_due_soon", "wo_breached"]);
    expect(digest.recommendedActions).toEqual(
      expect.arrayContaining([
        "Escalate breached launch work orders to the district implementation owner.",
        "Confirm owners for due-soon launch work orders."
      ])
    );
    expect(skippedDigest.workOrderIds).toEqual([]);
    expect(skippedDigest.recommendedActions).toEqual([
      "Enable launch SLA auto review before scheduled monitoring can run."
    ]);
    expect(failedDigest.workOrderIds).toEqual([]);
    expect(failedDigest.recommendedActions).toEqual([
      "Review the failed server-side launch SLA monitor digest before retrying.",
      "Reduce monitor scope or raise the backend timeout budget through controlled configuration."
    ]);
  });

  it("builds district, approval, and policy remediation work orders from a snapshot", () => {
    const snapshot = cloneEnterpriseSnapshot();
    const unit = snapshot.organizationUnits[0];
    const requirement: LaunchApprovalGateRequirement = {
      id: "launch_blockers_clear",
      label: "Clear launch blockers",
      status: "blocked",
      ownerRole: "school_admin",
      message: "Launch blockers must be resolved."
    };
    const violation = {
      id: "violation_launch_policy",
      tenantId: snapshot.tenant.id,
      decisionId: "decision_launch_policy",
      action: "resource.share",
      severity: "critical",
      status: "open",
      actorId: snapshot.user.id,
      actorName: snapshot.user.name,
      entityType: "resource",
      entityId: "res_001",
      reasons: ["External sharing requires approval."],
      createdAt: "2026-06-15T10:00:00.000Z"
    } satisfies EnterpriseSnapshot["policyViolations"][number];

    const districtWorkOrder = buildLocalLaunchWorkOrderForUnitAction(
      snapshot,
      {
        organizationUnitId: unit.id,
        action: "create_capacity_plan",
        note: "Confirm rollout seats."
      },
      unit,
      "2026-06-15T10:00:00.000Z",
      "notification_capacity"
    );
    const approvalWorkOrder = buildLocalLaunchApprovalRequirementWorkOrder(snapshot, {
      requirement,
      now: "2026-06-15T10:00:00.000Z",
      notificationId: "notification_approval",
      note: "Admin note."
    });
    const policyWorkOrder = buildLocalPolicyViolationWorkOrder(snapshot, {
      violation,
      now: "2026-06-15T10:00:00.000Z",
      notificationId: "notification_policy"
    });

    expect(districtWorkOrder).toEqual(
      expect.objectContaining({
        tenantId: snapshot.tenant.id,
        organizationUnitId: unit.id,
        category: "capacity_plan",
        priority: "high",
        status: "open",
        ownerUserId: snapshot.user.id,
        sourceNotificationId: "notification_capacity"
      })
    );
    expect(approvalWorkOrder).toEqual(
      expect.objectContaining({
        category: "review_triage",
        priority: "urgent",
        sourceApprovalRequirementId: requirement.id,
        sourceNotificationId: "notification_approval"
      })
    );
    expect(policyWorkOrder).toEqual(
      expect.objectContaining({
        category: "policy_remediation",
        priority: "urgent",
        sourcePolicyViolationId: violation.id,
        sourceNotificationId: "notification_policy"
      })
    );
  });

  it("records a skipped scheduled launch SLA monitor run with digest and audit evidence", () => {
    const snapshot = {
      ...cloneEnterpriseSnapshot(),
      launchOperationsPolicy: {
        ...enterpriseSnapshot.launchOperationsPolicy,
        autoReviewEnabled: false,
        dueSoonHours: 2,
        escalateOverdueHours: 24
      },
      launchSlaDigests: [],
      launchWorkOrders: [
        workOrder({
          id: "wo_due_soon",
          title: "Due soon launch owner confirmation",
          priority: "urgent",
          dueAt: "2026-06-15T13:00:00.000Z"
        })
      ]
    };
    const nowMs = new Date("2026-06-15T12:00:00.000Z").getTime();
    const queue = buildLocalLaunchWorkOrderQueueSummary(
      snapshot,
      nowMs,
      "2026-06-15T12:00:00.000Z"
    );

    const result = runLocalLaunchSlaMonitorDigestRecord({
      input: {
        trigger: "scheduled"
      },
      status: "skipped",
      snapshot,
      auditLog: [],
      queue,
      nowMs,
      createdAt: "2026-06-15T12:00:00.000Z",
      createAuditLogEntry: auditEntry
    });

    expect(result.digest).toMatchObject({
      trigger: "scheduled",
      status: "skipped",
      dueSoon: 1,
      overdue: 0,
      breached: 0,
      eventsCreated: 0,
      notificationsCreated: 0,
      escalated: 0,
      workOrderIds: [],
      note: "Launch SLA auto review is paused."
    });
    expect(result.snapshot.launchSlaDigests[0]).toEqual(result.digest);
    expect(result.auditLog[0]).toMatchObject({
      action: "launch.sla_monitor.run",
      metadata: {
        trigger: "scheduled",
        status: "skipped",
        dueSoon: 1,
        workOrderCount: 0
      }
    });
  });

  it("records a completed launch SLA monitor run from reviewed queue evidence", () => {
    const snapshot = {
      ...cloneEnterpriseSnapshot(),
      launchOperationsPolicy: {
        ...enterpriseSnapshot.launchOperationsPolicy,
        dueSoonHours: 2,
        escalateOverdueHours: 24
      },
      launchSlaDigests: [],
      launchWorkOrders: [
        workOrder({
          id: "wo_due_soon",
          title: "Due soon launch owner confirmation",
          priority: "urgent",
          dueAt: "2026-06-15T13:00:00.000Z",
          slaStatus: "due_soon"
        })
      ]
    };
    const nowMs = new Date("2026-06-15T12:00:00.000Z").getTime();
    const queue = buildLocalLaunchWorkOrderQueueSummary(
      snapshot,
      nowMs,
      "2026-06-15T12:00:00.000Z"
    );

    const result = runLocalLaunchSlaMonitorDigestRecord({
      input: {
        trigger: "manual",
        note: "Reviewed launch operations queue."
      },
      status: "completed",
      snapshot,
      auditLog: [],
      queue,
      eventsCreated: 1,
      notificationsCreated: 1,
      escalated: 0,
      nowMs,
      createdAt: "2026-06-15T12:00:00.000Z",
      createAuditLogEntry: auditEntry
    });

    expect(result.digest).toMatchObject({
      trigger: "manual",
      status: "completed",
      dueSoon: 1,
      eventsCreated: 1,
      notificationsCreated: 1,
      escalated: 0,
      workOrderIds: ["wo_due_soon"],
      note: "Reviewed launch operations queue."
    });
    expect(result.snapshot.launchSlaDigests[0]).toEqual(result.digest);
    expect(result.auditLog[0]).toMatchObject({
      action: "launch.sla_monitor.run",
      metadata: {
        trigger: "manual",
        status: "completed",
        eventsCreated: 1,
        notificationsCreated: 1,
        workOrderCount: 1
      }
    });
  });

  it("runs scheduled launch SLA monitor as skipped when auto review is paused", async () => {
    const snapshot = {
      ...cloneEnterpriseSnapshot(),
      launchOperationsPolicy: {
        ...enterpriseSnapshot.launchOperationsPolicy,
        autoReviewEnabled: false,
        dueSoonHours: 2,
        escalateOverdueHours: 24
      },
      launchSlaDigests: [],
      launchWorkOrders: [
        workOrder({
          id: "wo_due_soon",
          title: "Due soon launch owner confirmation",
          priority: "urgent",
          dueAt: "2026-06-15T13:00:00.000Z"
        })
      ]
    };
    const nowMs = new Date("2026-06-15T12:00:00.000Z").getTime();
    let reviewCalled = false;

    const result = await runLocalLaunchSlaMonitor({
      input: {
        trigger: "scheduled",
        note: "  Operations paused auto-review. "
      },
      snapshot,
      auditLog: [],
      nowMs,
      reviewLaunchWorkOrderSla: async () => {
        reviewCalled = true;
        throw new Error("SLA review should not run while scheduled auto-review is paused.");
      },
      createAuditLogEntry: auditEntry
    });

    expect(reviewCalled).toBe(false);
    expect(result.digest).toMatchObject({
      trigger: "scheduled",
      status: "skipped",
      dueSoon: 1,
      overdue: 0,
      breached: 0,
      workOrderIds: [],
      note: "Operations paused auto-review."
    });
    expect(result.snapshot.launchSlaDigests[0]).toEqual(result.digest);
    expect(result.auditLog[0]).toMatchObject({
      action: "launch.sla_monitor.run",
      metadata: {
        trigger: "scheduled",
        status: "skipped",
        dueSoon: 1,
        workOrderCount: 0
      }
    });
  });

  it("runs local launch SLA monitor review before recording the completed digest", async () => {
    const snapshot = {
      ...cloneEnterpriseSnapshot(),
      launchOperationsPolicy: {
        ...enterpriseSnapshot.launchOperationsPolicy,
        dueSoonHours: 2,
        escalateOverdueHours: 24
      },
      launchSlaDigests: [],
      launchWorkOrders: [
        workOrder({
          id: "wo_due_soon",
          title: "Due soon launch owner confirmation",
          priority: "urgent",
          dueAt: "2026-06-15T13:00:00.000Z"
        })
      ]
    };
    const reviewedAt = "2026-06-15T12:00:00.000Z";
    const nowMs = new Date(reviewedAt).getTime();
    const queue = buildLocalLaunchWorkOrderQueueSummary(snapshot, nowMs, reviewedAt);
    let reviewInput: unknown;

    const result = await runLocalLaunchSlaMonitor({
      input: {
        trigger: "manual",
        note: "  Reviewed launch queue. "
      },
      snapshot,
      auditLog: [],
      nowMs,
      reviewLaunchWorkOrderSla: async (input) => {
        reviewInput = input;

        return {
          snapshot,
          auditLog: [
            auditEntry("launch.work_order.sla_reviewed", "enterprise", snapshot.tenant.id, {
              eventsCreated: 1
            })
          ],
          queue,
          reviewedAt,
          eventsCreated: 1,
          notificationsCreated: 1,
          escalated: 0
        };
      },
      createAuditLogEntry: auditEntry
    });

    expect(reviewInput).toEqual({
      dueSoonHours: 2,
      escalateOverdueHours: 24,
      note: "Reviewed launch queue."
    });
    expect(result.digest).toMatchObject({
      trigger: "manual",
      status: "completed",
      dueSoon: 1,
      eventsCreated: 1,
      notificationsCreated: 1,
      escalated: 0,
      workOrderIds: ["wo_due_soon"],
      note: "Reviewed launch queue."
    });
    expect(result.auditLog[0]).toMatchObject({
      action: "launch.sla_monitor.run",
      metadata: {
        trigger: "manual",
        status: "completed",
        eventsCreated: 1,
        notificationsCreated: 1,
        workOrderCount: 1
      }
    });
    expect(result.auditLog[1]).toMatchObject({
      action: "launch.work_order.sla_reviewed"
    });
  });

  it("creates launch approval work orders with notifications and audit evidence", () => {
    const snapshot = {
      ...cloneEnterpriseSnapshot(),
      launchWorkOrders: []
    };
    const requirement: LaunchApprovalGateRequirement = {
      id: "launch_blockers_clear",
      label: "Clear launch blockers",
      status: "blocked",
      ownerRole: "school_admin",
      message: "Launch blockers must be resolved."
    };
    const packet = {
      approvalGate: {
        status: "blocked",
        requirements: [requirement]
      }
    } as LaunchEvidencePacket;

    const result = runLocalLaunchApprovalWorkOrderCreation({
      input: {
        note: "Prepare the approval packet."
      },
      snapshot,
      auditLog: [],
      packet,
      now,
      notificationIdForRequirement: (requirementId) => `notification_${requirementId}`,
      createAuditLogEntry: auditEntry
    });

    expect(result.workOrders).toHaveLength(1);
    expect(result.workOrders[0]).toMatchObject({
      category: "review_triage",
      priority: "urgent",
      sourceApprovalRequirementId: "launch_blockers_clear",
      sourceNotificationId: "notification_launch_blockers_clear"
    });
    expect(result.snapshot.launchWorkOrders[0]).toEqual(result.workOrders[0]);
    expect(result.snapshot.adminNotifications[0]).toMatchObject({
      id: "notification_launch_blockers_clear",
      category: "launch_readiness",
      entityId: result.workOrders[0].id
    });
    expect(result.auditLog.map((entry) => entry.action)).toEqual([
      "launch.approval_work_orders.created",
      "launch.work_order.created"
    ]);
    expect(result.auditLog[0].metadata).toMatchObject({
      created: 1,
      skipped: 0,
      approvalGateStatus: "blocked",
      requirementIds: "launch_blockers_clear"
    });
  });

  it("skips existing launch approval work orders without adding audit entries", () => {
    const snapshot = {
      ...cloneEnterpriseSnapshot(),
      launchWorkOrders: [
        workOrder({
          id: "existing_launch_blocker",
          sourceApprovalRequirementId: "launch_blockers_clear",
          status: "open"
        })
      ]
    };
    const previousAudit = auditEntry("workspace.mode.updated", "workspace", enterpriseSnapshot.user.id);
    const packet = {
      approvalGate: {
        status: "blocked",
        requirements: [
          {
            id: "launch_blockers_clear",
            label: "Clear launch blockers",
            status: "blocked",
            ownerRole: "school_admin",
            message: "Launch blockers must be resolved."
          }
        ]
      }
    } as LaunchEvidencePacket;

    const result = runLocalLaunchApprovalWorkOrderCreation({
      snapshot,
      auditLog: [previousAudit],
      packet,
      now,
      createAuditLogEntry: auditEntry
    });

    expect(result.workOrders).toEqual([]);
    expect(result.skippedRequirementIds).toEqual(["launch_blockers_clear"]);
    expect(result.auditLog).toEqual([previousAudit]);
  });

  it("creates policy violation work orders with notifications and audit evidence", () => {
    const violation = {
      id: "violation_launch_policy",
      tenantId: enterpriseSnapshot.tenant.id,
      decisionId: "decision_launch_policy",
      action: "resource.share",
      severity: "critical",
      status: "open",
      actorId: enterpriseSnapshot.user.id,
      actorName: enterpriseSnapshot.user.name,
      entityType: "resource",
      entityId: "res_001",
      reasons: ["External sharing requires approval."],
      createdAt: now
    } satisfies EnterpriseSnapshot["policyViolations"][number];
    const snapshot = {
      ...cloneEnterpriseSnapshot(),
      launchWorkOrders: [],
      policyViolations: [violation]
    };

    const result = runLocalPolicyViolationWorkOrderCreation({
      input: {
        violationIds: ["violation_launch_policy"],
        note: "Prepare remediation evidence."
      },
      snapshot,
      auditLog: [],
      now,
      notificationIdForViolation: (violationId) => `notification_${violationId}`,
      createAuditLogEntry: auditEntry
    });

    expect(result.workOrders).toHaveLength(1);
    expect(result.workOrders[0]).toMatchObject({
      category: "policy_remediation",
      priority: "urgent",
      sourcePolicyViolationId: "violation_launch_policy",
      sourceNotificationId: "notification_violation_launch_policy"
    });
    expect(result.snapshot.adminNotifications[0]).toMatchObject({
      id: "notification_violation_launch_policy",
      category: "security",
      entityId: result.workOrders[0].id
    });
    expect(result.auditLog.map((entry) => entry.action)).toEqual([
      "policy.violation.work_orders.created",
      "launch.work_order.created"
    ]);
    expect(result.auditLog[0].metadata).toMatchObject({
      created: 1,
      skipped: 0,
      violationIds: "violation_launch_policy"
    });
  });

  it("reviews launch work order SLA state with events, notifications, escalation, and audit evidence", () => {
    const snapshot = {
      ...cloneEnterpriseSnapshot(),
      launchOperationsPolicy: {
        ...enterpriseSnapshot.launchOperationsPolicy,
        dueSoonHours: 2,
        escalateOverdueHours: 24,
        notifyOnDueSoon: true,
        notifyOnOverdue: true
      },
      launchWorkOrders: [
        workOrder({
          id: "wo_due_soon",
          title: "Due soon launch owner confirmation",
          priority: "urgent",
          ownerUserId: enterpriseSnapshot.user.id,
          dueAt: "2026-06-15T13:00:00.000Z",
          slaStatus: "on_track"
        }),
        workOrder({
          id: "wo_breached",
          title: "Breached evidence handoff",
          category: "evidence_handoff",
          priority: "high",
          dueAt: "2026-06-14T00:00:00.000Z",
          slaStatus: "on_track"
        })
      ],
      adminNotifications: []
    };
    const reviewedAt = "2026-06-15T12:00:00.000Z";
    const result = runLocalLaunchWorkOrderSlaReview({
      input: {
        note: "Ops review note."
      },
      snapshot,
      auditLog: [],
      nowMs: new Date(reviewedAt).getTime(),
      reviewedAt,
      notificationIdForEvent: (eventType) => `notification_${eventType}`,
      escalationIdForWorkOrder: (workOrderId) => `escalation_${workOrderId}`,
      eventIdForWorkOrder: (workOrderId, eventType) => `event_${workOrderId}_${eventType}`,
      createAuditLogEntry: auditEntry
    });

    expect(result).toMatchObject({
      reviewedAt,
      eventsCreated: 2,
      notificationsCreated: 2,
      escalated: 1
    });
    expect(result.snapshot.adminNotifications.map((notification) => notification.id)).toEqual([
      "notification_due_soon",
      "notification_breach_escalated"
    ]);
    expect(result.snapshot.launchWorkOrders).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: "wo_due_soon",
          slaStatus: "due_soon",
          slaEvents: [
            expect.objectContaining({
              id: "event_wo_due_soon_due_soon",
              type: "due_soon",
              notificationId: "notification_due_soon"
            })
          ]
        }),
        expect.objectContaining({
          id: "wo_breached",
          slaStatus: "breached",
          slaBreachedAt: reviewedAt,
          escalationLevel: 1,
          escalationHistory: [
            expect.objectContaining({
              id: "escalation_wo_breached",
              notificationId: "notification_breach_escalated"
            })
          ],
          slaEvents: [
            expect.objectContaining({
              id: "event_wo_breached_breach_escalated",
              type: "breach_escalated"
            })
          ]
        })
      ])
    );
    expect(result.auditLog[0]).toMatchObject({
      action: "launch.work_order.sla_reviewed",
      metadata: {
        dueSoonHours: 2,
        escalateOverdueHours: 24,
        eventsCreated: 2,
        notificationsCreated: 2,
        escalated: 1
      }
    });
  });
});
