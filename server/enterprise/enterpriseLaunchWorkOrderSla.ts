import { randomUUID } from "crypto";
import type {
  AdminNotification,
  EnterpriseSnapshot,
  LaunchOperationsPolicy,
  LaunchWorkOrder,
  LaunchWorkOrderSlaEventType,
  LaunchWorkOrderSlaStatus,
  ReviewLaunchWorkOrderSlaInput
} from "../../src/features/enterprise/types";

export interface LaunchWorkOrderSlaState {
  status: LaunchWorkOrderSlaStatus;
  eventType?: Exclude<LaunchWorkOrderSlaEventType, "due_date_changed">;
  message: string;
}

export interface LaunchWorkOrderSlaReviewActor {
  id: string;
  name: string;
  tenantId: string;
}

export interface ApplyLaunchWorkOrderSlaReviewInput {
  actor: LaunchWorkOrderSlaReviewActor;
  isVisibleToActor: (workOrder: LaunchWorkOrder) => boolean;
  nowMs: number;
  policy: LaunchOperationsPolicy;
  request: ReviewLaunchWorkOrderSlaInput;
  reviewedAt: string;
  snapshot: EnterpriseSnapshot;
  idSuffixFactory?: () => string;
}

export interface LaunchWorkOrderSlaReviewApplication {
  escalated: number;
  eventsCreated: number;
  notifications: AdminNotification[];
  snapshot: EnterpriseSnapshot;
}

export function launchWorkOrderSlaState(
  workOrder: LaunchWorkOrder,
  now: number,
  dueSoonHours: number,
  escalateOverdueHours: number
): LaunchWorkOrderSlaState {
  if (workOrder.status === "completed") {
    return {
      status: "on_track",
      eventType: undefined,
      message: "Completed launch work order is outside SLA review."
    };
  }

  const dueTime = new Date(workOrder.dueAt).getTime();

  if (!Number.isFinite(dueTime)) {
    return {
      status: "on_track",
      eventType: undefined,
      message: "Launch work order has no valid due date."
    };
  }

  const overdueHours = (now - dueTime) / (60 * 60 * 1000);

  if (overdueHours >= escalateOverdueHours) {
    return {
      status: "breached",
      eventType: "breach_escalated",
      message: `${workOrder.title} breached launch SLA by ${Math.floor(overdueHours)} hour(s).`
    };
  }

  if (dueTime < now) {
    return {
      status: "overdue",
      eventType: "overdue",
      message: `${workOrder.title} is overdue for launch operations.`
    };
  }

  if (dueTime <= now + dueSoonHours * 60 * 60 * 1000) {
    return {
      status: "due_soon",
      eventType: "due_soon",
      message: `${workOrder.title} is due within ${dueSoonHours} hour(s).`
    };
  }

  return {
    status: "on_track",
    eventType: undefined,
    message: `${workOrder.title} is on track.`
  };
}

export function hasLaunchWorkOrderSlaEventForDueAt(
  workOrder: LaunchWorkOrder,
  eventType: NonNullable<LaunchWorkOrderSlaState["eventType"]>,
  dueAt: string
): boolean {
  return Boolean(
    workOrder.slaEvents?.some((event) => event.type === eventType && event.nextDueAt === dueAt)
  );
}

export function applyLaunchWorkOrderSlaReview(
  input: ApplyLaunchWorkOrderSlaReviewInput
): LaunchWorkOrderSlaReviewApplication {
  const notifications: AdminNotification[] = [];
  let eventsCreated = 0;
  let escalated = 0;

  const launchWorkOrders = input.snapshot.launchWorkOrders.map((workOrder) => {
    if (workOrder.status === "completed" || !input.isVisibleToActor(workOrder)) {
      return workOrder;
    }

    const slaState = launchWorkOrderSlaState(
      workOrder,
      input.nowMs,
      input.request.dueSoonHours ?? input.policy.dueSoonHours,
      input.request.escalateOverdueHours ?? input.policy.escalateOverdueHours
    );
    const alreadyRecorded =
      !slaState.eventType ||
      hasLaunchWorkOrderSlaEventForDueAt(workOrder, slaState.eventType, workOrder.dueAt);
    const message = input.request.note?.trim() || slaState.message;
    let notificationId: string | undefined;
    let escalationEvent: NonNullable<LaunchWorkOrder["escalationHistory"]>[number] | undefined;

    const shouldNotify =
      !alreadyRecorded &&
      slaState.eventType &&
      ((slaState.eventType === "due_soon" && input.policy.notifyOnDueSoon) ||
        (slaState.eventType !== "due_soon" && input.policy.notifyOnOverdue));

    if (shouldNotify && slaState.eventType) {
      const notification = buildLaunchWorkOrderSlaNotification({
        actor: input.actor,
        eventType: slaState.eventType,
        id: launchSlaReviewId(
          `notification_launch_sla_${slaState.eventType}`,
          input.nowMs,
          input.idSuffixFactory
        ),
        message,
        reviewedAt: input.reviewedAt,
        workOrder
      });
      notifications.push(notification);
      notificationId = notification.id;
    }

    if (!alreadyRecorded && slaState.eventType) {
      eventsCreated += 1;
    }

    if (!alreadyRecorded && slaState.eventType === "breach_escalated") {
      escalated += 1;
      escalationEvent = {
        id: launchSlaReviewId("launch_sla_escalation", input.nowMs, input.idSuffixFactory),
        level: (workOrder.escalationLevel ?? 0) + 1,
        actorId: input.actor.id,
        actorName: input.actor.name,
        reason: message,
        notificationId,
        createdAt: input.reviewedAt
      };
    }

    return {
      ...workOrder,
      slaStatus: slaState.status,
      slaBreachedAt:
        slaState.status === "breached"
          ? workOrder.slaBreachedAt ?? input.reviewedAt
          : workOrder.slaBreachedAt,
      slaEvents:
        !alreadyRecorded && slaState.eventType
          ? [
              {
                id: launchSlaReviewId(
                  `launch_sla_event_${slaState.eventType}`,
                  input.nowMs,
                  input.idSuffixFactory
                ),
                type: slaState.eventType,
                actorId: input.actor.id,
                actorName: input.actor.name,
                message,
                nextDueAt: workOrder.dueAt,
                notificationId,
                createdAt: input.reviewedAt
              },
              ...(workOrder.slaEvents ?? [])
            ]
          : workOrder.slaEvents,
      escalationLevel: escalationEvent?.level ?? workOrder.escalationLevel,
      escalationHistory: escalationEvent
        ? [escalationEvent, ...(workOrder.escalationHistory ?? [])]
        : workOrder.escalationHistory,
      updatedAt:
        slaState.status !== (workOrder.slaStatus ?? "on_track")
          ? input.reviewedAt
          : workOrder.updatedAt
    };
  });

  return {
    escalated,
    eventsCreated,
    notifications,
    snapshot: {
      ...input.snapshot,
      launchWorkOrders,
      adminNotifications: notifications.length
        ? [...notifications, ...input.snapshot.adminNotifications]
        : input.snapshot.adminNotifications
    }
  };
}

export function launchWorkOrderSlaReviewAuditMetadata(input: {
  dueSoonHours: number;
  escalated: number;
  escalateOverdueHours: number;
  eventsCreated: number;
  notificationsCreated: number;
  policy: LaunchOperationsPolicy;
}): Record<string, boolean | number> {
  return {
    dueSoonHours: input.dueSoonHours,
    escalateOverdueHours: input.escalateOverdueHours,
    autoReviewEnabled: input.policy.autoReviewEnabled,
    notifyOnDueSoon: input.policy.notifyOnDueSoon,
    notifyOnOverdue: input.policy.notifyOnOverdue,
    eventsCreated: input.eventsCreated,
    notificationsCreated: input.notificationsCreated,
    escalated: input.escalated
  };
}

function buildLaunchWorkOrderSlaNotification(input: {
  actor: LaunchWorkOrderSlaReviewActor;
  eventType: NonNullable<LaunchWorkOrderSlaState["eventType"]>;
  id: string;
  message: string;
  reviewedAt: string;
  workOrder: LaunchWorkOrder;
}): AdminNotification {
  return {
    id: input.id,
    tenantId: input.actor.tenantId,
    category: "launch_readiness",
    severity:
      input.eventType === "breach_escalated"
        ? "critical"
        : input.eventType === "overdue"
          ? "warning"
          : "info",
    status: "unread",
    title:
      input.eventType === "breach_escalated"
        ? `Launch SLA breached: ${input.workOrder.title}`
        : input.eventType === "overdue"
          ? `Launch work order overdue: ${input.workOrder.title}`
          : `Launch work order due soon: ${input.workOrder.title}`,
    message: input.message,
    entityType: "launch_work_order",
    entityId: input.workOrder.id,
    createdAt: input.reviewedAt
  };
}

function launchSlaReviewId(
  prefix: string,
  nowMs: number,
  idSuffixFactory: (() => string) | undefined
): string {
  return `${prefix}_${nowMs}_${(idSuffixFactory ?? defaultLaunchSlaReviewIdSuffix)()}`;
}

function defaultLaunchSlaReviewIdSuffix(): string {
  return randomUUID().slice(0, 8);
}
