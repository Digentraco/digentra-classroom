import type { QueryResultRow } from "pg";
import { nonEmptyString } from "./requestPrimitives";
import type { PostgresClientLike } from "./postgresTransaction";
import { withWorkerPostgresTransaction } from "./postgresTransaction";

/**
 * Slice S26 (`launchWorkOrderWriteModel.ts`) extracts the launch work-order
 * mutation boundary: direct work-order updates, SLA review, and SLA monitor
 * runs. Shared launch queue/readiness helpers stay injected from the Worker
 * shell because launch readiness, incidents, risk, and read models still use
 * them until their own slices move.
 */

export type LaunchWorkOrderCategory =
  | "unit_activation"
  | "capacity_plan"
  | "review_triage"
  | "evidence_handoff"
  | "policy_remediation"
  | "incident_response";
export type LaunchWorkOrderPriority = "normal" | "high" | "urgent";
export type LaunchWorkOrderStatus = "open" | "in_progress" | "blocked" | "completed";
export type LaunchWorkOrderVisibleScope = "tenant" | "organization_unit";
export type LaunchWorkOrderSlaStatus = "on_track" | "due_soon" | "overdue" | "breached";
export type LaunchWorkOrderSlaEventType =
  | "due_soon"
  | "overdue"
  | "breach_escalated"
  | "due_date_changed";
export type OrganizationUnitType = "district" | "school" | "department";
export type OrganizationUnitStatus = "implementation" | "active" | "paused" | "archived";
export type LaunchSlaMonitorTrigger = "manual" | "scheduled";
export type LaunchSlaMonitorStatus = "completed" | "skipped" | "failed";
export type WorkerLaunchWorkOrderSlaReviewEventType = Exclude<
  LaunchWorkOrderSlaEventType,
  "due_date_changed"
>;

export type WorkerSessionAuthority = {
  expiresAt: string;
  externalKey: string;
  organizationUnitId?: string;
  organizationUnitName?: string;
  roles: string[];
  userExternalKey: string;
  userName: string;
  userUuid: string;
};

export type WorkerOrganizationUnit = {
  id: string;
  name: string;
  parentId?: string;
  status: OrganizationUnitStatus;
  type: OrganizationUnitType;
};

export type LaunchWorkOrderAssignmentEvent = {
  actorId: string;
  actorName: string;
  createdAt: string;
  id: string;
  nextOwnerName: string;
  nextOwnerUserId: string;
  note?: string;
  previousOwnerName?: string;
  previousOwnerUserId?: string;
};

export type LaunchWorkOrderEscalationEvent = {
  actorId: string;
  actorName: string;
  createdAt: string;
  id: string;
  level: number;
  notificationId?: string;
  reason: string;
};

export type LaunchWorkOrderSlaEvent = {
  actorId: string;
  actorName: string;
  createdAt: string;
  id: string;
  message: string;
  nextDueAt?: string;
  notificationId?: string;
  previousDueAt?: string;
  type: LaunchWorkOrderSlaEventType;
};

export type LaunchWorkOrder = {
  assignmentHistory?: LaunchWorkOrderAssignmentEvent[];
  category: LaunchWorkOrderCategory;
  completedAt?: string;
  createdAt: string;
  description: string;
  dueAt: string;
  escalationHistory?: LaunchWorkOrderEscalationEvent[];
  escalationLevel?: number;
  id: string;
  organizationUnitId: string;
  organizationUnitName: string;
  ownerName?: string;
  ownerUserId?: string;
  priority: LaunchWorkOrderPriority;
  slaBreachedAt?: string;
  slaEvents?: LaunchWorkOrderSlaEvent[];
  slaStatus?: LaunchWorkOrderSlaStatus;
  sourceAction?: string;
  sourceApprovalRequirementId?: string;
  sourceNotificationId?: string;
  sourcePolicyViolationId?: string;
  status: LaunchWorkOrderStatus;
  tenantId: string;
  title: string;
  updatedAt?: string;
};

export type WorkerLaunchWorkOrderUpdateInput = {
  dueAt?: string;
  note?: string;
  ownerName?: string;
  ownerUserId?: string;
  priority?: LaunchWorkOrderPriority;
  status?: LaunchWorkOrderStatus;
};

export type WorkerLaunchWorkOrderSlaReviewInput = {
  dueSoonHours?: number;
  escalateOverdueHours?: number;
  note?: string;
};

export type WorkerLaunchSlaMonitorInput = {
  note?: string;
  trigger?: LaunchSlaMonitorTrigger;
};

export type WorkerLaunchWorkOrderSlaState = {
  eventType?: WorkerLaunchWorkOrderSlaReviewEventType;
  message: string;
  status: LaunchWorkOrderSlaStatus;
};

export type WorkerLaunchWorkOrderTargetOwner = {
  id: string;
  name: string;
  organizationUnitId?: string;
  status: string;
};

export type LaunchOperationsPolicy = {
  autoReviewEnabled: boolean;
  dueSoonHours: number;
  escalateOverdueHours: number;
  notifyOnDueSoon: boolean;
  notifyOnOverdue: boolean;
  updatedAt?: string;
};

export type LaunchWorkOrderRow = QueryResultRow & {
  external_key: string;
  organization_unit_external_key: string | null;
  organization_unit_name: string | null;
  payload: unknown;
  status: string | null;
  title: string | null;
  updated_at: Date | string | null;
};

export type LaunchWorkOrderQueueSummary = {
  assignedToMe: number;
  averageHoursOpen: number;
  blocked: number;
  breached: number;
  canManageAll: boolean;
  completed: number;
  dueSoon: number;
  generatedAt: string;
  inProgress: number;
  maxEscalationLevel: number;
  open: number;
  overdue: number;
  slaReviewRecommended: boolean;
  tenantId: string;
  total: number;
  unassigned: number;
  urgent: number;
  visibleOrganizationUnitId?: string;
  visibleOrganizationUnitName?: string;
  visibleScope: LaunchWorkOrderVisibleScope;
  workOrders: LaunchWorkOrder[];
};

export type LaunchSlaMonitorDigest = {
  actorId: string;
  actorName: string;
  breached: number;
  createdAt: string;
  dueSoon: number;
  escalated: number;
  eventsCreated: number;
  failureReason?: string;
  id: string;
  note?: string;
  notificationsCreated: number;
  overdue: number;
  policy: LaunchOperationsPolicy;
  recommendedActions: string[];
  runtimeMs?: number;
  status: LaunchSlaMonitorStatus;
  tenantId: string;
  timeoutMs?: number;
  trigger: LaunchSlaMonitorTrigger;
  workOrderIds: string[];
};

export type WorkerAdminNotification = {
  category: "roster_sync" | "roster_import" | "launch_readiness" | "customer_success" | "review_queue" | "incident_response" | "service_health" | "security" | "policy" | "billing";
  createdAt: string;
  entityId?: string;
  entityType?: string;
  id: string;
  message: string;
  readAt?: string;
  resolvedAt?: string;
  severity: "info" | "warning" | "critical";
  status: "unread" | "read" | "resolved";
  tenantId: string;
  title: string;
};

export type WorkerPolicyViolation = {
  acknowledgedAt?: string;
  acknowledgedBy?: string;
  action: string;
  actorId: string;
  actorName: string;
  createdAt: string;
  decisionId: string;
  entityId?: string;
  entityType: string;
  id: string;
  reasons: string[];
  resolutionNote?: string;
  resolvedAt?: string;
  resolvedBy?: string;
  severity: string;
  status: string;
  tenantId: string;
};

export type WorkerOperationalRecordWrite = {
  completedAt?: string | null;
  dueAt?: string | null;
  externalKey: string;
  occurredAt?: string | null;
  orderIndex: number;
  payload: Record<string, unknown>;
  recordType: string;
  relatedEntityId?: string | null;
  relatedEntityType?: string | null;
  severity?: string | null;
  startedAt?: string | null;
  status?: string | null;
  title?: string | null;
};

export type UsageOperationalRecordRow = QueryResultRow & {
  external_key: string;
  payload: unknown;
  payload_integrity_version?: string | null;
  payload_sha256?: string | null;
  record_type?: string | null;
};

type WorkerAuthorizationStatus = 400 | 401 | 403 | 404 | 409 | 503;

type WorkerLaunchWorkOrderSlaReviewResult = {
  escalated: number;
  eventsCreated: number;
  notificationsCreated: number;
  queue: LaunchWorkOrderQueueSummary;
  reviewedAt: string;
};

type WorkerLaunchSlaMonitorResult = {
  digest: LaunchSlaMonitorDigest;
  queue: LaunchWorkOrderQueueSummary;
};

function timestampMs(value: unknown): number | undefined {
  const parsed = typeof value === "string" || value instanceof Date ? Date.parse(String(value)) : NaN;

  return Number.isFinite(parsed) ? parsed : undefined;
}

function launchWorkOrderSlaStatusFor(input: {
  now: number;
  policy: LaunchOperationsPolicy;
  workOrder: LaunchWorkOrder;
}): LaunchWorkOrderSlaStatus {
  if (input.workOrder.status === "completed") {
    return "on_track";
  }

  const dueTime = timestampMs(input.workOrder.dueAt);

  if (dueTime === undefined) {
    return "on_track";
  }

  const overdueHours = (input.now - dueTime) / (60 * 60 * 1000);

  if (overdueHours >= input.policy.escalateOverdueHours) {
    return "breached";
  }

  if (dueTime < input.now) {
    return "overdue";
  }

  if (dueTime <= input.now + input.policy.dueSoonHours * 60 * 60 * 1000) {
    return "due_soon";
  }

  return "on_track";
}

function launchWorkOrderSlaStateForReview(input: {
  now: number;
  policy: LaunchOperationsPolicy;
  workOrder: LaunchWorkOrder;
}): WorkerLaunchWorkOrderSlaState {
  if (input.workOrder.status === "completed") {
    return {
      message: "Completed launch work order is outside SLA review.",
      status: "on_track"
    };
  }

  const dueTime = timestampMs(input.workOrder.dueAt);

  if (dueTime === undefined) {
    return {
      message: "Launch work order has no valid due date.",
      status: "on_track"
    };
  }

  const overdueHours = (input.now - dueTime) / (60 * 60 * 1000);

  if (overdueHours >= input.policy.escalateOverdueHours) {
    return {
      eventType: "breach_escalated",
      message: `${input.workOrder.title} breached launch SLA by ${Math.floor(overdueHours)} hour(s).`,
      status: "breached"
    };
  }

  if (dueTime < input.now) {
    return {
      eventType: "overdue",
      message: `${input.workOrder.title} is overdue for launch operations.`,
      status: "overdue"
    };
  }

  if (dueTime <= input.now + input.policy.dueSoonHours * 60 * 60 * 1000) {
    return {
      eventType: "due_soon",
      message: `${input.workOrder.title} is due within ${input.policy.dueSoonHours} hour(s).`,
      status: "due_soon"
    };
  }

  return {
    message: `${input.workOrder.title} is on track.`,
    status: "on_track"
  };
}

function hasLaunchWorkOrderSlaEventForDueAt(input: {
  dueAt: string;
  eventType: WorkerLaunchWorkOrderSlaReviewEventType;
  workOrder: LaunchWorkOrder;
}): boolean {
  return Boolean(
    input.workOrder.slaEvents?.some(
      (event) => event.type === input.eventType && event.nextDueAt === input.dueAt
    )
  );
}

function launchWorkOrderSlaReviewId(prefix: string, nowMs: number): string {
  return `${prefix}_${nowMs}_${crypto.randomUUID().slice(0, 8)}`;
}

function launchWorkOrderSlaNotificationForReview(input: {
  authority: WorkerSessionAuthority;
  eventType: WorkerLaunchWorkOrderSlaReviewEventType;
  message: string;
  reviewedAt: string;
  tenantExternalKey: string;
  workOrder: LaunchWorkOrder;
}): WorkerAdminNotification {
  return {
    category: "launch_readiness",
    createdAt: input.reviewedAt,
    entityId: input.workOrder.id,
    entityType: "launch_work_order",
    id: launchWorkOrderSlaReviewId(
      `notification_launch_sla_${input.eventType}`,
      timestampMs(input.reviewedAt) ?? Date.now()
    ),
    message: input.message,
    severity:
      input.eventType === "breach_escalated"
        ? "critical"
        : input.eventType === "overdue"
          ? "warning"
          : "info",
    status: "unread",
    tenantId: input.tenantExternalKey,
    title:
      input.eventType === "breach_escalated"
        ? `Launch SLA breached: ${input.workOrder.title}`
        : input.eventType === "overdue"
          ? `Launch work order overdue: ${input.workOrder.title}`
          : `Launch work order due soon: ${input.workOrder.title}`
  };
}

function applyWorkerLaunchWorkOrderSlaReview(input: {
  authority: WorkerSessionAuthority;
  isWorkOrderVisibleToAuthority(input: {
    authority: WorkerSessionAuthority;
    organizationUnits: WorkerOrganizationUnit[];
    workOrder: LaunchWorkOrder;
  }): boolean;
  now: Date;
  organizationUnits: WorkerOrganizationUnit[];
  policy: LaunchOperationsPolicy;
  requestBody: WorkerLaunchWorkOrderSlaReviewInput;
  tenantExternalKey: string;
  workOrders: LaunchWorkOrder[];
}): {
  escalated: number;
  eventsCreated: number;
  notifications: WorkerAdminNotification[];
  reviewedAt: string;
  workOrders: LaunchWorkOrder[];
} {
  const reviewedAt = input.now.toISOString();
  const nowMs = input.now.getTime();
  const notifications: WorkerAdminNotification[] = [];
  let escalated = 0;
  let eventsCreated = 0;

  const workOrders = input.workOrders.map((workOrder) => {
    if (
      workOrder.status === "completed" ||
      !input.isWorkOrderVisibleToAuthority({
        authority: input.authority,
        organizationUnits: input.organizationUnits,
        workOrder
      })
    ) {
      return workOrder;
    }

    const slaState = launchWorkOrderSlaStateForReview({
      now: nowMs,
      policy: input.policy,
      workOrder
    });
    const alreadyRecorded =
      !slaState.eventType ||
      hasLaunchWorkOrderSlaEventForDueAt({
        dueAt: workOrder.dueAt,
        eventType: slaState.eventType,
        workOrder
      });
    const message = input.requestBody.note?.trim() || slaState.message;
    const shouldNotify =
      !alreadyRecorded &&
      slaState.eventType &&
      ((slaState.eventType === "due_soon" && input.policy.notifyOnDueSoon) ||
        (slaState.eventType !== "due_soon" && input.policy.notifyOnOverdue));
    const notification = shouldNotify && slaState.eventType
      ? launchWorkOrderSlaNotificationForReview({
          authority: input.authority,
          eventType: slaState.eventType,
          message,
          reviewedAt,
          tenantExternalKey: input.tenantExternalKey,
          workOrder
        })
      : undefined;
    const escalationEvent =
      !alreadyRecorded && slaState.eventType === "breach_escalated"
        ? {
            actorId: input.authority.userExternalKey,
            actorName: input.authority.userName,
            createdAt: reviewedAt,
            id: launchWorkOrderSlaReviewId("launch_sla_escalation", nowMs),
            level: (workOrder.escalationLevel ?? 0) + 1,
            notificationId: notification?.id,
            reason: message
          }
        : undefined;

    if (notification) {
      notifications.push(notification);
    }

    if (!alreadyRecorded && slaState.eventType) {
      eventsCreated += 1;
    }

    if (escalationEvent) {
      escalated += 1;
    }

    return {
      ...workOrder,
      escalationHistory: escalationEvent
        ? [escalationEvent, ...(workOrder.escalationHistory ?? [])]
        : workOrder.escalationHistory,
      escalationLevel: escalationEvent?.level ?? workOrder.escalationLevel,
      slaBreachedAt:
        slaState.status === "breached"
          ? workOrder.slaBreachedAt ?? reviewedAt
          : workOrder.slaBreachedAt,
      slaEvents:
        !alreadyRecorded && slaState.eventType
          ? [
              {
                actorId: input.authority.userExternalKey,
                actorName: input.authority.userName,
                createdAt: reviewedAt,
                id: launchWorkOrderSlaReviewId(
                  `launch_sla_event_${slaState.eventType}`,
                  nowMs
                ),
                message,
                nextDueAt: workOrder.dueAt,
                notificationId: notification?.id,
                type: slaState.eventType
              },
              ...(workOrder.slaEvents ?? [])
            ]
          : workOrder.slaEvents,
      slaStatus: slaState.status,
      updatedAt:
        slaState.status !== (workOrder.slaStatus ?? "on_track")
          ? reviewedAt
          : workOrder.updatedAt
    };
  });

  return {
    escalated,
    eventsCreated,
    notifications,
    reviewedAt,
    workOrders
  };
}

function launchWorkOrderSlaReviewChanged(input: {
  next: LaunchWorkOrder;
  previous: LaunchWorkOrder;
}): boolean {
  return (
    input.next.slaStatus !== input.previous.slaStatus ||
    input.next.slaBreachedAt !== input.previous.slaBreachedAt ||
    input.next.updatedAt !== input.previous.updatedAt ||
    (input.next.slaEvents?.length ?? 0) !== (input.previous.slaEvents?.length ?? 0) ||
    input.next.escalationLevel !== input.previous.escalationLevel ||
    (input.next.escalationHistory?.length ?? 0) !==
      (input.previous.escalationHistory?.length ?? 0)
  );
}

function launchWorkOrderSlaReviewAuditMetadata(input: {
  escalated: number;
  eventsCreated: number;
  notificationsCreated: number;
  policy: LaunchOperationsPolicy;
}): Record<string, boolean | number> {
  return {
    autoReviewEnabled: input.policy.autoReviewEnabled,
    dueSoonHours: input.policy.dueSoonHours,
    escalated: input.escalated,
    escalateOverdueHours: input.policy.escalateOverdueHours,
    eventsCreated: input.eventsCreated,
    notificationsCreated: input.notificationsCreated,
    notifyOnDueSoon: input.policy.notifyOnDueSoon,
    notifyOnOverdue: input.policy.notifyOnOverdue
  };
}

function launchSlaMonitorRecommendedActions(
  queue: LaunchWorkOrderQueueSummary,
  status: LaunchSlaMonitorStatus
): string[] {
  if (status === "skipped") {
    return ["Enable launch SLA auto review before scheduled monitoring can run."];
  }

  if (status === "failed") {
    return [
      "Review the failed server-side launch SLA monitor digest before retrying.",
      "Reduce monitor scope or raise LAUNCH_SLA_MONITOR_TIMEOUT_MS through controlled backend configuration."
    ];
  }

  const actions: string[] = [];

  if (queue.breached) {
    actions.push("Escalate breached launch work orders to the district implementation owner.");
  }

  if (queue.overdue) {
    actions.push("Clear overdue launch work orders before the next rollout checkpoint.");
  }

  if (queue.dueSoon) {
    actions.push("Confirm owners for due-soon launch work orders.");
  }

  if (queue.unassigned) {
    actions.push("Assign every open launch work order to an accountable owner.");
  }

  return actions.length ? actions : ["No launch SLA follow-up is required from this monitor run."];
}

function launchSlaMonitorWorkOrderIds(queue: LaunchWorkOrderQueueSummary): string[] {
  return queue.workOrders
    .filter(
      (workOrder) =>
        workOrder.status !== "completed" &&
        ["due_soon", "overdue", "breached"].includes(workOrder.slaStatus ?? "on_track")
    )
    .slice(0, 50)
    .map((workOrder) => workOrder.id);
}

function buildWorkerLaunchSlaMonitorDigest(input: {
  authority: WorkerSessionAuthority;
  createdAt: string;
  escalated: number;
  eventsCreated: number;
  failureReason?: string;
  note?: string;
  notificationsCreated: number;
  policy: LaunchOperationsPolicy;
  queue: LaunchWorkOrderQueueSummary;
  runtimeMs?: number;
  status: LaunchSlaMonitorStatus;
  tenantExternalKey: string;
  timeoutMs?: number;
  trigger: LaunchSlaMonitorTrigger;
}): LaunchSlaMonitorDigest {
  const skipped = input.status === "skipped" || input.status === "failed";

  return {
    actorId: input.authority.userExternalKey,
    actorName: input.authority.userName,
    breached: input.queue.breached,
    createdAt: input.createdAt,
    dueSoon: input.queue.dueSoon,
    escalated: input.escalated,
    eventsCreated: input.eventsCreated,
    failureReason: input.failureReason,
    id: launchWorkOrderSlaReviewId(
      "launch_sla_digest",
      timestampMs(input.createdAt) ?? Date.now()
    ),
    note: input.note,
    notificationsCreated: input.notificationsCreated,
    overdue: input.queue.overdue,
    policy: input.policy,
    recommendedActions: launchSlaMonitorRecommendedActions(input.queue, input.status),
    runtimeMs: input.runtimeMs,
    status: input.status,
    tenantId: input.tenantExternalKey,
    timeoutMs: input.timeoutMs,
    trigger: input.trigger,
    workOrderIds: skipped ? [] : launchSlaMonitorWorkOrderIds(input.queue)
  };
}

function workerLaunchSlaMonitorDigestRecordWrite(input: {
  digest: LaunchSlaMonitorDigest;
  occurredAt: string;
}): WorkerOperationalRecordWrite {
  return {
    externalKey: input.digest.id,
    occurredAt: input.occurredAt,
    orderIndex: 0,
    payload: { ...input.digest },
    recordType: "launch_sla_digest",
    severity:
      input.digest.status === "failed"
        ? "critical"
        : input.digest.breached > 0
          ? "warning"
          : "info",
    status: input.digest.status,
    title: `Launch SLA monitor ${input.digest.status}`
  };
}

function launchSlaMonitorRunAuditMetadata(
  digest: LaunchSlaMonitorDigest
): Record<string, number | string> {
  return {
    breached: digest.breached,
    dueSoon: digest.dueSoon,
    escalated: digest.escalated,
    eventsCreated: digest.eventsCreated,
    notificationsCreated: digest.notificationsCreated,
    overdue: digest.overdue,
    status: digest.status,
    trigger: digest.trigger,
    ...(digest.runtimeMs === undefined ? {} : { runtimeMs: digest.runtimeMs }),
    ...(digest.timeoutMs === undefined ? {} : { timeoutMs: digest.timeoutMs }),
    ...(digest.failureReason ? { failureReason: digest.failureReason } : {}),
    workOrderCount: digest.workOrderIds.length
  };
}

function launchWorkOrderScopeIdsForUnit(
  organizationUnits: WorkerOrganizationUnit[],
  unit: WorkerOrganizationUnit
): Set<string> {
  if (unit.type !== "district") {
    return new Set([unit.id]);
  }

  return new Set([
    unit.id,
    ...organizationUnits
      .filter((candidate) => candidate.parentId === unit.id && candidate.status !== "archived")
      .map((candidate) => candidate.id)
  ]);
}

function launchWorkOrderEscalationNotificationForUpdate(input: {
  authority: WorkerSessionAuthority;
  now: string;
  requestBody: WorkerLaunchWorkOrderUpdateInput;
  tenantExternalKey: string;
  workOrder: LaunchWorkOrder;
}): WorkerAdminNotification | undefined {
  return input.requestBody.status === "blocked" && input.workOrder.status !== "blocked"
    ? {
        category: "launch_readiness",
        createdAt: input.now,
        entityId: input.workOrder.id,
        entityType: "launch_work_order",
        id: `notification_launch_work_order_blocked_${Date.now()}_${crypto.randomUUID().slice(0, 8)}`,
        message:
          input.requestBody.note?.trim() ||
          `${input.workOrder.organizationUnitName} has a blocked launch work order that needs escalation.`,
        severity: "critical",
        status: "unread",
        tenantId: input.tenantExternalKey,
        title: `Launch work order blocked: ${input.workOrder.title}`
      }
    : undefined;
}

export type LaunchWorkOrderWriteModelDependencies<Config> = {
  adminNotificationRecordWrite(input: {
    notification: WorkerAdminNotification;
    occurredAt: string;
  }): WorkerOperationalRecordWrite;
  appendAuditLogEntry(input: {
    action: string;
    authority: WorkerSessionAuthority;
    client: PostgresClientLike;
    createdAt: Date;
    entityId: string;
    entityType: string;
    metadata: Record<string, boolean | null | number | string>;
    request: Request;
    requestId: string;
    tenantExternalKey: string;
    tenantUuid: string;
  }): Promise<unknown>;
  applyLaunchWorkOrderUpdate(input: {
    authority: WorkerSessionAuthority;
    escalationNotification?: WorkerAdminNotification;
    now: string;
    requestBody: WorkerLaunchWorkOrderUpdateInput;
    targetOwner?: WorkerLaunchWorkOrderTargetOwner;
    workOrder: LaunchWorkOrder;
  }): LaunchWorkOrder;
  authorizeWorkerSessionForRoute(input: {
    audience: string;
    client: PostgresClientLike;
    config: Config;
    now: Date;
    permission: "implementation.manage";
    request: Request;
    sessionProof: string;
    tenantExternalKey: string;
    tenantUuid: string;
  }): Promise<WorkerSessionAuthority>;
  buildLaunchWorkOrderQueueSummary(input: {
    authority: WorkerSessionAuthority;
    nowMs?: number;
    organizationUnits: WorkerOrganizationUnit[];
    policy: LaunchOperationsPolicy;
    tenantExternalKey: string;
    workOrders: LaunchWorkOrder[];
  }): LaunchWorkOrderQueueSummary;
  canManageAllLaunchWorkOrdersForAuthority(authority: WorkerSessionAuthority): boolean;
  createAuthorizationError(status: WorkerAuthorizationStatus, code: string): Error;
  isLaunchWorkOrderVisibleToAuthority(input: {
    authority: WorkerSessionAuthority;
    organizationUnits: WorkerOrganizationUnit[];
    workOrder: LaunchWorkOrder;
  }): boolean;
  launchOperationsPolicyFromRow(row: QueryResultRow | undefined): LaunchOperationsPolicy;
  launchOperationsPolicyReadModelSql: string;
  launchWorkOrderForUpdateSql: string;
  launchWorkOrderFromRow(row: LaunchWorkOrderRow, tenantExternalKey: string): LaunchWorkOrder;
  launchWorkOrderOrganizationUnitsSql: string;
  launchWorkOrderRecordWrite(input: {
    occurredAt: string;
    workOrder: LaunchWorkOrder;
  }): WorkerOperationalRecordWrite;
  launchWorkOrderRowFromQueryRow(row: QueryResultRow): LaunchWorkOrderRow;
  launchWorkOrderSlaReviewForUpdateSql: string;
  launchWorkOrderTargetOwnerForUpdateSql: string;
  launchWorkOrderUpdatedAuditMetadata(input: {
    escalationNotification?: WorkerAdminNotification;
    requestBody: WorkerLaunchWorkOrderUpdateInput;
    targetOwner?: WorkerLaunchWorkOrderTargetOwner;
    workOrder: LaunchWorkOrder;
  }): Record<string, boolean | null | number | string>;
  organizationUnitFromRow(row: QueryResultRow): WorkerOrganizationUnit;
  policyViolationForStatusForUpdateSql: string;
  policyViolationFromRow(
    row: UsageOperationalRecordRow,
    tenantExternalKey: string
  ): Promise<WorkerPolicyViolation>;
  policyViolationRecordWrite(input: {
    occurredAt: string;
    violation: WorkerPolicyViolation;
  }): WorkerOperationalRecordWrite;
  requiredSessionProof(request: Request): string;
  resolveLaunchWorkOrderOrganizationUnitUuid(input: {
    client: PostgresClientLike;
    existingOrganizationUnitUuid?: string | null;
    organizationUnitId: string;
    tenantUuid: string;
  }): Promise<string>;
  serviceName: string;
  tenantExternalKeyToUuid(scope: string, externalKey: string | undefined): Promise<string>;
  upsertOperationalRecord(input: {
    client: PostgresClientLike;
    organizationUnitUuid?: string;
    record: WorkerOperationalRecordWrite;
    tenantUuid: string;
  }): Promise<unknown>;
};

export function createLaunchWorkOrderWriteModel<Config>(
  dependencies: LaunchWorkOrderWriteModelDependencies<Config>
): {
  reviewLaunchWorkOrderSlaInPostgres(input: {
    audience: string;
    config: Config;
    connectionString: string;
    createPostgresClient(connectionString: string): PostgresClientLike;
    now: Date;
    request: Request;
    requestBody: WorkerLaunchWorkOrderSlaReviewInput;
    requestId: string;
    tenantExternalKey: string;
  }): Promise<WorkerLaunchWorkOrderSlaReviewResult>;
  runLaunchSlaMonitorInPostgres(input: {
    audience: string;
    config: Config;
    connectionString: string;
    createPostgresClient(connectionString: string): PostgresClientLike;
    now: Date;
    request: Request;
    requestBody: WorkerLaunchSlaMonitorInput;
    requestId: string;
    tenantExternalKey: string;
  }): Promise<WorkerLaunchSlaMonitorResult>;
  updateLaunchWorkOrderInPostgres(input: {
    audience: string;
    config: Config;
    connectionString: string;
    createPostgresClient(connectionString: string): PostgresClientLike;
    now: Date;
    request: Request;
    requestBody: WorkerLaunchWorkOrderUpdateInput;
    requestId: string;
    tenantExternalKey: string;
    workOrderId: string;
  }): Promise<LaunchWorkOrder>;
} {
  async function resolveLaunchWorkOrderTargetOwner(input: {
    authority: WorkerSessionAuthority;
    client: PostgresClientLike;
    organizationUnits: WorkerOrganizationUnit[];
    requestBody: WorkerLaunchWorkOrderUpdateInput;
    tenantUuid: string;
    workOrder: LaunchWorkOrder;
  }): Promise<WorkerLaunchWorkOrderTargetOwner | undefined> {
    const ownerChangeRequested =
      input.requestBody.ownerUserId !== undefined || input.requestBody.ownerName !== undefined;

    if (!ownerChangeRequested) {
      return undefined;
    }

    if (!input.requestBody.ownerUserId) {
      throw dependencies.createAuthorizationError(400, "launch_work_order_owner_required");
    }

    if (
      input.requestBody.ownerUserId !== input.authority.userExternalKey &&
      !dependencies.canManageAllLaunchWorkOrdersForAuthority(input.authority)
    ) {
      throw dependencies.createAuthorizationError(403, "launch_work_order_scope_denied");
    }

    const targetOwner =
      input.requestBody.ownerUserId === input.authority.userExternalKey
        ? {
            id: input.authority.userExternalKey,
            name: input.authority.userName,
            organizationUnitId: input.authority.organizationUnitId,
            status: "active"
          }
        : undefined;

    if (targetOwner) {
      return targetOwner;
    }

    const result = await input.client.query(dependencies.launchWorkOrderTargetOwnerForUpdateSql, [
      input.tenantUuid,
      input.requestBody.ownerUserId
    ]);
    const row = result.rows[0];
    const ownerId = nonEmptyString(row?.user_external_key);
    const ownerName = nonEmptyString(row?.user_name);
    const status = nonEmptyString(row?.user_status);

    if (!ownerId || !ownerName || !status) {
      throw dependencies.createAuthorizationError(404, "launch_work_order_owner_not_found");
    }

    if (status !== "active") {
      throw dependencies.createAuthorizationError(409, "launch_work_order_owner_inactive");
    }

    const owner: WorkerLaunchWorkOrderTargetOwner = {
      id: ownerId,
      name: ownerName,
      organizationUnitId: nonEmptyString(row?.organization_unit_external_key),
      status
    };

    if (owner.organizationUnitId) {
      const ownerUnit = input.organizationUnits.find((unit) => unit.id === owner.organizationUnitId);
      const ownerScopeIds = ownerUnit
        ? launchWorkOrderScopeIdsForUnit(input.organizationUnits, ownerUnit)
        : new Set<string>();

      if (!ownerScopeIds.has(input.workOrder.organizationUnitId)) {
        throw dependencies.createAuthorizationError(409, "launch_work_order_owner_scope_mismatch");
      }
    }

    return owner;
  }

  async function updateLaunchWorkOrderInPostgres(input: {
    audience: string;
    config: Config;
    connectionString: string;
    createPostgresClient(connectionString: string): PostgresClientLike;
    now: Date;
    request: Request;
    requestBody: WorkerLaunchWorkOrderUpdateInput;
    requestId: string;
    tenantExternalKey: string;
    workOrderId: string;
  }): Promise<LaunchWorkOrder> {
    const sessionProof = dependencies.requiredSessionProof(input.request);
    const tenantUuid = await dependencies.tenantExternalKeyToUuid(
      "enterprise_tenant",
      input.tenantExternalKey
    );

    return withWorkerPostgresTransaction({
      serviceName: dependencies.serviceName,
      clientEndError: "launch_work_order_update_write_model_client_end_failed",
      connectionString: input.connectionString,
      createPostgresClient: input.createPostgresClient,
      rollbackError: "launch_work_order_update_write_model_rollback_failed",
      run: async (client) => {
        await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenantUuid]);
        const authority = await dependencies.authorizeWorkerSessionForRoute({
          audience: input.audience,
          client,
          config: input.config,
          now: input.now,
          permission: "implementation.manage",
          request: input.request,
          sessionProof,
          tenantExternalKey: input.tenantExternalKey,
          tenantUuid,
        });

        const organizationUnitResult = await client.query(
          dependencies.launchWorkOrderOrganizationUnitsSql,
          [tenantUuid]
        );
        const organizationUnits = organizationUnitResult.rows.map(dependencies.organizationUnitFromRow);
        const workOrderResult = await client.query(dependencies.launchWorkOrderForUpdateSql, [
          tenantUuid,
          input.workOrderId
        ]);
        const workOrderRow = workOrderResult.rows[0] as
          | (LaunchWorkOrderRow & { organization_unit_uuid?: string | null })
          | undefined;
        const workOrder = workOrderRow
          ? dependencies.launchWorkOrderFromRow(workOrderRow, input.tenantExternalKey)
          : undefined;

        if (!workOrder) {
          throw dependencies.createAuthorizationError(404, "launch_work_order_not_found");
        }

        if (
          workOrder.id !== input.workOrderId ||
          workOrder.tenantId !== input.tenantExternalKey ||
          !dependencies.isLaunchWorkOrderVisibleToAuthority({
            authority,
            organizationUnits,
            workOrder
          })
        ) {
          throw dependencies.createAuthorizationError(403, "launch_work_order_scope_denied");
        }

        const organizationUnitUuid = await dependencies.resolveLaunchWorkOrderOrganizationUnitUuid({
          client,
          existingOrganizationUnitUuid: workOrderRow?.organization_unit_uuid,
          organizationUnitId: workOrder.organizationUnitId,
          tenantUuid
        });
        const targetOwner = await resolveLaunchWorkOrderTargetOwner({
          authority,
          client,
          organizationUnits,
          requestBody: input.requestBody,
          tenantUuid,
          workOrder
        });
        const nowIso = input.now.toISOString();
        const escalationNotification = launchWorkOrderEscalationNotificationForUpdate({
          authority,
          now: nowIso,
          requestBody: input.requestBody,
          tenantExternalKey: input.tenantExternalKey,
          workOrder
        });
        const shouldResolvePolicyViolation =
          input.requestBody.status === "completed" && Boolean(workOrder.sourcePolicyViolationId);
        let resolvedPolicyViolation: WorkerPolicyViolation | undefined;

        if (shouldResolvePolicyViolation) {
          if (!input.requestBody.note?.trim()) {
            throw dependencies.createAuthorizationError(
              400,
              "launch_work_order_policy_resolution_note_required"
            );
          }

          const violationResult = await client.query(dependencies.policyViolationForStatusForUpdateSql, [
            tenantUuid,
            workOrder.sourcePolicyViolationId
          ]);
          const existingRow = violationResult.rows[0] as UsageOperationalRecordRow | undefined;
          const linkedViolation = existingRow
            ? await dependencies.policyViolationFromRow(existingRow, input.tenantExternalKey)
            : undefined;

          if (!linkedViolation) {
            throw dependencies.createAuthorizationError(409, "launch_work_order_policy_violation_not_found");
          }

          if (linkedViolation.status !== "resolved") {
            resolvedPolicyViolation = {
              ...linkedViolation,
              resolutionNote: `${input.requestBody.note.trim()} Remediated through work order ${workOrder.id}.`,
              resolvedAt: nowIso,
              resolvedBy: authority.userName,
              status: "resolved"
            };
          }
        }

        const updatedWorkOrder = dependencies.applyLaunchWorkOrderUpdate({
          authority,
          escalationNotification,
          now: nowIso,
          requestBody: input.requestBody,
          targetOwner,
          workOrder
        });

        await dependencies.upsertOperationalRecord({
          client,
          organizationUnitUuid,
          record: dependencies.launchWorkOrderRecordWrite({
            occurredAt: nowIso,
            workOrder: updatedWorkOrder
          }),
          tenantUuid
        });

        if (escalationNotification) {
          await dependencies.upsertOperationalRecord({
            client,
            record: dependencies.adminNotificationRecordWrite({
              notification: escalationNotification,
              occurredAt: nowIso
            }),
            tenantUuid
          });
        }

        if (resolvedPolicyViolation) {
          await dependencies.upsertOperationalRecord({
            client,
            record: dependencies.policyViolationRecordWrite({
              occurredAt: nowIso,
              violation: resolvedPolicyViolation
            }),
            tenantUuid
          });
        }

        await dependencies.appendAuditLogEntry({
          action: "launch.work_order.updated",
          authority,
          client,
          createdAt: input.now,
          entityId: updatedWorkOrder.id,
          entityType: "launch_work_order",
          metadata: dependencies.launchWorkOrderUpdatedAuditMetadata({
            escalationNotification,
            requestBody: input.requestBody,
            targetOwner,
            workOrder
          }),
          request: input.request,
          requestId: input.requestId,
          tenantExternalKey: input.tenantExternalKey,
          tenantUuid
        });

        if (resolvedPolicyViolation) {
          await dependencies.appendAuditLogEntry({
            action: "policy.violation.resolved",
            authority,
            client,
            createdAt: input.now,
            entityId: resolvedPolicyViolation.id,
            entityType: "policy_violation",
            metadata: {
              resolutionNote: input.requestBody.note?.trim() ?? null,
              sourceWorkOrderId: workOrder.id,
              status: "resolved"
            },
            request: input.request,
            requestId: input.requestId,
            tenantExternalKey: input.tenantExternalKey,
            tenantUuid
          });
        }

        return updatedWorkOrder;
      }
    });
  }

  async function reviewLaunchWorkOrderSlaInPostgres(input: {
    audience: string;
    config: Config;
    connectionString: string;
    createPostgresClient(connectionString: string): PostgresClientLike;
    now: Date;
    request: Request;
    requestBody: WorkerLaunchWorkOrderSlaReviewInput;
    requestId: string;
    tenantExternalKey: string;
  }): Promise<WorkerLaunchWorkOrderSlaReviewResult> {
    const sessionProof = dependencies.requiredSessionProof(input.request);
    const tenantUuid = await dependencies.tenantExternalKeyToUuid(
      "enterprise_tenant",
      input.tenantExternalKey
    );

    return withWorkerPostgresTransaction({
      serviceName: dependencies.serviceName,
      clientEndError: "launch_work_order_sla_review_write_model_client_end_failed",
      connectionString: input.connectionString,
      createPostgresClient: input.createPostgresClient,
      rollbackError: "launch_work_order_sla_review_write_model_rollback_failed",
      run: async (client) => {
        await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenantUuid]);
        const authority = await dependencies.authorizeWorkerSessionForRoute({
          audience: input.audience,
          client,
          config: input.config,
          now: input.now,
          permission: "implementation.manage",
          request: input.request,
          sessionProof,
          tenantExternalKey: input.tenantExternalKey,
          tenantUuid
        });

        const organizationUnitResult = await client.query(
          dependencies.launchWorkOrderOrganizationUnitsSql,
          [tenantUuid]
        );
        const policyResult = await client.query(dependencies.launchOperationsPolicyReadModelSql, [
          tenantUuid
        ]);
        const workOrderResult = await client.query(
          dependencies.launchWorkOrderSlaReviewForUpdateSql,
          [tenantUuid]
        );
        const organizationUnits = organizationUnitResult.rows.map(dependencies.organizationUnitFromRow);
        const basePolicy = dependencies.launchOperationsPolicyFromRow(policyResult.rows[0]);
        const policy: LaunchOperationsPolicy = {
          ...basePolicy,
          dueSoonHours: input.requestBody.dueSoonHours ?? basePolicy.dueSoonHours,
          escalateOverdueHours:
            input.requestBody.escalateOverdueHours ?? basePolicy.escalateOverdueHours
        };
        const rows = workOrderResult.rows as (
          QueryResultRow & { organization_unit_uuid?: string | null }
        )[];
        const workOrders = rows.map((row) =>
          dependencies.launchWorkOrderFromRow(
            dependencies.launchWorkOrderRowFromQueryRow(row),
            input.tenantExternalKey
          )
        );
        const review = applyWorkerLaunchWorkOrderSlaReview({
          authority,
          isWorkOrderVisibleToAuthority: dependencies.isLaunchWorkOrderVisibleToAuthority,
          now: input.now,
          organizationUnits,
          policy,
          requestBody: input.requestBody,
          tenantExternalKey: input.tenantExternalKey,
          workOrders
        });

        for (let index = 0; index < review.workOrders.length; index += 1) {
          const workOrder = review.workOrders[index]!;
          const previous = workOrders[index]!;

          if (!launchWorkOrderSlaReviewChanged({ next: workOrder, previous })) {
            continue;
          }

          const row = rows[index];
          const organizationUnitUuid = await dependencies.resolveLaunchWorkOrderOrganizationUnitUuid({
            client,
            existingOrganizationUnitUuid:
              typeof row?.organization_unit_uuid === "string"
                ? row.organization_unit_uuid
                : undefined,
            organizationUnitId: workOrder.organizationUnitId,
            tenantUuid
          });

          await dependencies.upsertOperationalRecord({
            client,
            organizationUnitUuid,
            record: dependencies.launchWorkOrderRecordWrite({
              occurredAt: review.reviewedAt,
              workOrder
            }),
            tenantUuid
          });
        }

        for (const notification of review.notifications) {
          await dependencies.upsertOperationalRecord({
            client,
            record: dependencies.adminNotificationRecordWrite({
              notification,
              occurredAt: review.reviewedAt
            }),
            tenantUuid
          });
        }

        await dependencies.appendAuditLogEntry({
          action: "launch.work_order.sla_reviewed",
          authority,
          client,
          createdAt: input.now,
          entityId: input.tenantExternalKey,
          entityType: "enterprise",
          metadata: launchWorkOrderSlaReviewAuditMetadata({
            escalated: review.escalated,
            eventsCreated: review.eventsCreated,
            notificationsCreated: review.notifications.length,
            policy
          }),
          request: input.request,
          requestId: input.requestId,
          tenantExternalKey: input.tenantExternalKey,
          tenantUuid
        });

        const queue = dependencies.buildLaunchWorkOrderQueueSummary({
          authority,
          nowMs: input.now.getTime(),
          organizationUnits,
          policy,
          tenantExternalKey: input.tenantExternalKey,
          workOrders: review.workOrders
        });

        return {
          escalated: review.escalated,
          eventsCreated: review.eventsCreated,
          notificationsCreated: review.notifications.length,
          queue,
          reviewedAt: review.reviewedAt
        };
      }
    });
  }

  async function runLaunchSlaMonitorInPostgres(input: {
    audience: string;
    config: Config;
    connectionString: string;
    createPostgresClient(connectionString: string): PostgresClientLike;
    now: Date;
    request: Request;
    requestBody: WorkerLaunchSlaMonitorInput;
    requestId: string;
    tenantExternalKey: string;
  }): Promise<WorkerLaunchSlaMonitorResult> {
    const sessionProof = dependencies.requiredSessionProof(input.request);
    const tenantUuid = await dependencies.tenantExternalKeyToUuid(
      "enterprise_tenant",
      input.tenantExternalKey
    );

    return withWorkerPostgresTransaction({
      serviceName: dependencies.serviceName,
      clientEndError: "launch_sla_monitor_write_model_client_end_failed",
      connectionString: input.connectionString,
      createPostgresClient: input.createPostgresClient,
      rollbackError: "launch_sla_monitor_write_model_rollback_failed",
      run: async (client) => {
        await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenantUuid]);
        const authority = await dependencies.authorizeWorkerSessionForRoute({
          audience: input.audience,
          client,
          config: input.config,
          now: input.now,
          permission: "implementation.manage",
          request: input.request,
          sessionProof,
          tenantExternalKey: input.tenantExternalKey,
          tenantUuid
        });

        const trigger = input.requestBody.trigger ?? "manual";
        const monitorNote = input.requestBody.note?.trim();
        const nowIso = input.now.toISOString();
        const organizationUnitResult = await client.query(
          dependencies.launchWorkOrderOrganizationUnitsSql,
          [tenantUuid]
        );
        const policyResult = await client.query(dependencies.launchOperationsPolicyReadModelSql, [
          tenantUuid
        ]);
        const workOrderResult = await client.query(
          dependencies.launchWorkOrderSlaReviewForUpdateSql,
          [tenantUuid]
        );
        const organizationUnits = organizationUnitResult.rows.map(dependencies.organizationUnitFromRow);
        const policy = dependencies.launchOperationsPolicyFromRow(policyResult.rows[0]);
        const rows = workOrderResult.rows as (
          QueryResultRow & { organization_unit_uuid?: string | null }
        )[];
        const workOrders = rows.map((row) =>
          dependencies.launchWorkOrderFromRow(
            dependencies.launchWorkOrderRowFromQueryRow(row),
            input.tenantExternalKey
          )
        );
        let queue = dependencies.buildLaunchWorkOrderQueueSummary({
          authority,
          nowMs: input.now.getTime(),
          organizationUnits,
          policy,
          tenantExternalKey: input.tenantExternalKey,
          workOrders
        });
        let eventsCreated = 0;
        let notificationsCreated = 0;
        let escalated = 0;
        let status: LaunchSlaMonitorStatus = "completed";
        let digestNote = monitorNote;
        let reviewedWorkOrders = workOrders;

        if (trigger === "scheduled" && !policy.autoReviewEnabled) {
          status = "skipped";
          digestNote = monitorNote ?? "Launch SLA auto review is paused.";
        } else {
          const review = applyWorkerLaunchWorkOrderSlaReview({
            authority,
            isWorkOrderVisibleToAuthority: dependencies.isLaunchWorkOrderVisibleToAuthority,
            now: input.now,
            organizationUnits,
            policy,
            requestBody: {
              dueSoonHours: policy.dueSoonHours,
              escalateOverdueHours: policy.escalateOverdueHours,
              note: monitorNote ?? "Launch SLA monitor reviewed work orders."
            },
            tenantExternalKey: input.tenantExternalKey,
            workOrders
          });

          reviewedWorkOrders = review.workOrders;
          eventsCreated = review.eventsCreated;
          notificationsCreated = review.notifications.length;
          escalated = review.escalated;

          for (let index = 0; index < review.workOrders.length; index += 1) {
            const workOrder = review.workOrders[index]!;
            const previous = workOrders[index]!;

            if (!launchWorkOrderSlaReviewChanged({ next: workOrder, previous })) {
              continue;
            }

            const row = rows[index];
            const organizationUnitUuid = await dependencies.resolveLaunchWorkOrderOrganizationUnitUuid({
              client,
              existingOrganizationUnitUuid:
                typeof row?.organization_unit_uuid === "string"
                  ? row.organization_unit_uuid
                  : undefined,
              organizationUnitId: workOrder.organizationUnitId,
              tenantUuid
            });

            await dependencies.upsertOperationalRecord({
              client,
              organizationUnitUuid,
              record: dependencies.launchWorkOrderRecordWrite({
                occurredAt: review.reviewedAt,
                workOrder
              }),
              tenantUuid
            });
          }

          for (const notification of review.notifications) {
            await dependencies.upsertOperationalRecord({
              client,
              record: dependencies.adminNotificationRecordWrite({
                notification,
                occurredAt: review.reviewedAt
              }),
              tenantUuid
            });
          }

          await dependencies.appendAuditLogEntry({
            action: "launch.work_order.sla_reviewed",
            authority,
            client,
            createdAt: input.now,
            entityId: input.tenantExternalKey,
            entityType: "enterprise",
            metadata: launchWorkOrderSlaReviewAuditMetadata({
              escalated,
              eventsCreated,
              notificationsCreated,
              policy
            }),
            request: input.request,
            requestId: input.requestId,
            tenantExternalKey: input.tenantExternalKey,
            tenantUuid
          });

          queue = dependencies.buildLaunchWorkOrderQueueSummary({
            authority,
            nowMs: input.now.getTime(),
            organizationUnits,
            policy,
            tenantExternalKey: input.tenantExternalKey,
            workOrders: reviewedWorkOrders
          });
        }

        const digest = buildWorkerLaunchSlaMonitorDigest({
          authority,
          createdAt: nowIso,
          escalated,
          eventsCreated,
          note: digestNote,
          notificationsCreated,
          policy,
          queue,
          runtimeMs: 0,
          status,
          tenantExternalKey: input.tenantExternalKey,
          trigger
        });

        await dependencies.upsertOperationalRecord({
          client,
          record: workerLaunchSlaMonitorDigestRecordWrite({
            digest,
            occurredAt: digest.createdAt
          }),
          tenantUuid
        });
        await dependencies.appendAuditLogEntry({
          action: "launch.sla_monitor.run",
          authority,
          client,
          createdAt: input.now,
          entityId: input.tenantExternalKey,
          entityType: "enterprise",
          metadata: launchSlaMonitorRunAuditMetadata(digest),
          request: input.request,
          requestId: input.requestId,
          tenantExternalKey: input.tenantExternalKey,
          tenantUuid
        });

        return {
          digest,
          queue
        };
      }
    });
  }

  return {
    reviewLaunchWorkOrderSlaInPostgres,
    runLaunchSlaMonitorInPostgres,
    updateLaunchWorkOrderInPostgres
  };
}
