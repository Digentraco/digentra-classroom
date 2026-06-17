import { describe, expect, it } from "vitest";
import { enterpriseSnapshot } from "../../src/features/enterprise/mockEnterpriseData";
import type {
  EnterpriseSnapshot,
  LaunchWorkOrder
} from "../../src/features/enterprise/types";
import {
  applyLaunchWorkOrderSlaReview,
  hasLaunchWorkOrderSlaEventForDueAt,
  launchWorkOrderSlaReviewAuditMetadata,
  launchWorkOrderSlaState
} from "./enterpriseLaunchWorkOrderSla";

const now = new Date("2026-06-14T12:00:00.000Z").getTime();

function workOrder(overrides: Partial<LaunchWorkOrder> = {}): LaunchWorkOrder {
  return {
    id: "launch_work_order_unit",
    tenantId: enterpriseSnapshot.tenant.id,
    organizationUnitId: enterpriseSnapshot.organizationUnits[0]?.id ?? "org_unit",
    organizationUnitName: enterpriseSnapshot.organizationUnits[0]?.name ?? "Unit",
    category: "evidence_handoff",
    title: "Prepare launch evidence",
    description: "Unit test launch work order.",
    priority: "normal",
    status: "open",
    dueAt: "2026-06-14T18:00:00.000Z",
    createdAt: "2026-06-14T00:00:00.000Z",
    ...overrides
  };
}

describe("enterprise launch work-order SLA", () => {
  it("keeps completed and invalid due-date work orders outside active SLA review", () => {
    expect(launchWorkOrderSlaState(workOrder({ status: "completed" }), now, 12, 48)).toMatchObject({
      eventType: undefined,
      status: "on_track"
    });
    expect(launchWorkOrderSlaState(workOrder({ dueAt: "not-a-date" }), now, 12, 48)).toMatchObject({
      eventType: undefined,
      status: "on_track"
    });
  });

  it("classifies due soon, overdue, breached, and on-track states", () => {
    expect(
      launchWorkOrderSlaState(workOrder({ dueAt: "2026-06-14T20:00:00.000Z" }), now, 12, 48)
    ).toMatchObject({
      eventType: "due_soon",
      status: "due_soon"
    });
    expect(
      launchWorkOrderSlaState(workOrder({ dueAt: "2026-06-14T10:00:00.000Z" }), now, 12, 48)
    ).toMatchObject({
      eventType: "overdue",
      status: "overdue"
    });
    expect(
      launchWorkOrderSlaState(workOrder({ dueAt: "2026-06-12T00:00:00.000Z" }), now, 12, 48)
    ).toMatchObject({
      eventType: "breach_escalated",
      status: "breached"
    });
    expect(
      launchWorkOrderSlaState(workOrder({ dueAt: "2026-06-16T00:00:00.000Z" }), now, 12, 48)
    ).toMatchObject({
      eventType: undefined,
      status: "on_track"
    });
  });

  it("deduplicates SLA events by event type and due date", () => {
    const dueAt = "2026-06-14T20:00:00.000Z";
    const order = workOrder({
      dueAt,
      slaEvents: [
        {
          id: "sla_event_existing",
          type: "due_soon",
          actorId: "user_001",
          actorName: "Unit Test Admin",
          message: "Due soon",
          nextDueAt: dueAt,
          createdAt: "2026-06-14T08:00:00.000Z"
        }
      ]
    });

    expect(hasLaunchWorkOrderSlaEventForDueAt(order, "due_soon", dueAt)).toBe(true);
    expect(hasLaunchWorkOrderSlaEventForDueAt(order, "overdue", dueAt)).toBe(false);
    expect(hasLaunchWorkOrderSlaEventForDueAt(order, "due_soon", "2026-06-15T00:00:00.000Z")).toBe(false);
  });

  it("applies SLA reviews with notifications, escalation, and audit metadata", () => {
    let suffix = 0;
    const policy = {
      autoReviewEnabled: true,
      dueSoonHours: 12,
      escalateOverdueHours: 48,
      notifyOnDueSoon: true,
      notifyOnOverdue: true
    };
    const snapshot = {
      adminNotifications: [],
      launchWorkOrders: [
        workOrder({ id: "due_soon", dueAt: "2026-06-14T20:00:00.000Z" }),
        workOrder({ id: "overdue", dueAt: "2026-06-14T10:00:00.000Z" }),
        workOrder({ id: "breached", dueAt: "2026-06-12T00:00:00.000Z", escalationLevel: 1 }),
        workOrder({ id: "completed", status: "completed", dueAt: "2026-06-12T00:00:00.000Z" })
      ],
      tenant: enterpriseSnapshot.tenant
    } as unknown as EnterpriseSnapshot;

    const review = applyLaunchWorkOrderSlaReview({
      actor: {
        id: "admin_001",
        name: "Aylin Demir",
        tenantId: enterpriseSnapshot.tenant.id
      },
      idSuffixFactory: () => `unit_${++suffix}`,
      isVisibleToActor: () => true,
      nowMs: now,
      policy,
      request: { note: "Launch SLA review" },
      reviewedAt: "2026-06-14T12:00:00.000Z",
      snapshot
    });

    expect(review).toMatchObject({
      escalated: 1,
      eventsCreated: 3
    });
    expect(review.notifications.map((notification) => notification.severity)).toEqual([
      "info",
      "warning",
      "critical"
    ]);
    expect(review.snapshot.adminNotifications).toHaveLength(3);
    expect(review.snapshot.launchWorkOrders.map((item) => item.slaStatus)).toEqual([
      "due_soon",
      "overdue",
      "breached",
      undefined
    ]);
    expect(review.snapshot.launchWorkOrders[2]).toMatchObject({
      escalationLevel: 2,
      slaBreachedAt: "2026-06-14T12:00:00.000Z"
    });
    expect(review.snapshot.launchWorkOrders[2].escalationHistory?.[0]).toMatchObject({
      actorId: "admin_001",
      reason: "Launch SLA review"
    });
    expect(review.snapshot.launchWorkOrders[0].slaEvents?.[0]).toMatchObject({
      actorName: "Aylin Demir",
      message: "Launch SLA review",
      nextDueAt: "2026-06-14T20:00:00.000Z",
      type: "due_soon"
    });
    expect(
      launchWorkOrderSlaReviewAuditMetadata({
        dueSoonHours: 12,
        escalateOverdueHours: 48,
        eventsCreated: review.eventsCreated,
        notificationsCreated: review.notifications.length,
        escalated: review.escalated,
        policy
      })
    ).toEqual({
      autoReviewEnabled: true,
      dueSoonHours: 12,
      escalateOverdueHours: 48,
      escalated: 1,
      eventsCreated: 3,
      notificationsCreated: 3,
      notifyOnDueSoon: true,
      notifyOnOverdue: true
    });
  });
});
