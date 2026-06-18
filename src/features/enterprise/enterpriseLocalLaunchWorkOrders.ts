import { enterpriseSnapshot } from "./mockEnterpriseData";
import { EnterpriseApiError } from "./enterpriseApiErrors";
import { recomputeApprovalQueue } from "./enterpriseLocalLaunchReadiness";
import {
  normalizeLocalLaunchOperationsPolicy,
  withEnterpriseSnapshotDefaults
} from "./enterpriseLocalSnapshotDefaults";
import type {
  AdminNotification,
  AuditLogEntry,
  CreateLaunchApprovalWorkOrdersInput,
  CreatePolicyViolationWorkOrdersInput,
  DistrictLaunchUnitActionInput,
  EnterpriseSnapshot,
  LaunchApprovalGateRequirement,
  LaunchApprovalWorkOrderResult,
  LaunchEvidencePacket,
  LaunchOperationsPolicy,
  LaunchSlaMonitorDigest,
  LaunchSlaMonitorRunResult,
  LaunchSlaMonitorStatus,
  LaunchWorkOrder,
  LaunchWorkOrderQueueSummary,
  LaunchWorkOrderSlaReviewResult,
  PolicyViolationWorkOrderResult,
  ReviewLaunchWorkOrderSlaInput,
  RunLaunchSlaMonitorInput
} from "./types";

export function buildLocalLaunchWorkOrderForUnitAction(
  snapshot: EnterpriseSnapshot,
  input: DistrictLaunchUnitActionInput,
  unit: EnterpriseSnapshot["organizationUnits"][number],
  now: string,
  notificationId?: string
): LaunchWorkOrder {
  const dueAt =
    input.action === "open_review_triage"
      ? new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString()
      : input.action === "create_capacity_plan"
        ? new Date(Date.now() + 48 * 60 * 60 * 1000).toISOString()
        : now;
  const base = {
    id: `local_launch_work_order_${input.action}_${Date.now()}`,
    tenantId: unit.tenantId ?? snapshot.tenant.id,
    organizationUnitId: unit.id,
    organizationUnitName: unit.name,
    ownerUserId: snapshot.user.id,
    ownerName: snapshot.user.name,
    dueAt,
    sourceAction: input.action,
    sourceNotificationId: notificationId,
    createdAt: now,
    updatedAt: now
  };

  if (input.action === "open_review_triage") {
    return {
      ...base,
      category: "review_triage",
      title: `Triage launch reviews for ${unit.name}`,
      description:
        input.note?.trim() ||
        `Resolve curriculum review SLA and AI safety items blocking launch for ${unit.name}.`,
      priority: "urgent",
      status: "open"
    };
  }

  if (input.action === "create_capacity_plan") {
    return {
      ...base,
      category: "capacity_plan",
      title: `Create rollout capacity plan for ${unit.name}`,
      description:
        input.note?.trim() ||
        `Confirm seats, roster coverage, classrooms, and launch owner capacity for ${unit.name}.`,
      priority: "high",
      status: "open"
    };
  }

  return {
    ...base,
    category: "unit_activation",
    title:
      input.action === "activate_unit"
        ? `Activate ${unit.name} for rollout`
        : `Pause ${unit.name} rollout`,
    description:
      input.note?.trim() ||
      (input.action === "activate_unit"
        ? `${unit.name} was activated from the district launch console.`
        : `${unit.name} was paused from the district launch console.`),
    priority: input.action === "activate_unit" ? "high" : "normal",
    status: "completed",
    completedAt: now
  };
}

export function localLaunchApprovalWorkOrderCategory(
  requirement: LaunchApprovalGateRequirement
): LaunchWorkOrder["category"] {
  if (requirement.id === "launch_blockers_clear") {
    return "review_triage";
  }

  if (requirement.id === "tenant_activation") {
    return "unit_activation";
  }

  return "evidence_handoff";
}

export function localLaunchApprovalWorkOrderUnit(
  snapshot: EnterpriseSnapshot
): EnterpriseSnapshot["organizationUnits"][number] {
  const districtUnit = snapshot.organizationUnits.find((unit) => unit.type === "district");
  const unit = districtUnit ?? snapshot.organizationUnits[0];

  if (!unit) {
    throw new EnterpriseApiError("Launch work order scope is not configured.");
  }

  return unit;
}

export function buildLocalLaunchApprovalRequirementWorkOrder(
  snapshot: EnterpriseSnapshot,
  input: {
    requirement: LaunchApprovalGateRequirement;
    now: string;
    notificationId: string;
    note?: string;
  }
): LaunchWorkOrder {
  const unit = localLaunchApprovalWorkOrderUnit(snapshot);
  const priority: LaunchWorkOrder["priority"] =
    input.requirement.status === "blocked" ? "urgent" : "high";
  const dueHours = priority === "urgent" ? 24 : 48;

  return {
    id: `local_launch_work_order_approval_${input.requirement.id}_${Date.now()}`,
    tenantId: snapshot.tenant.id,
    organizationUnitId: unit.id,
    organizationUnitName: unit.name,
    category: localLaunchApprovalWorkOrderCategory(input.requirement),
    title: `Resolve approval gate: ${input.requirement.label}`,
    description: input.note?.trim()
      ? `${input.note.trim()} ${input.requirement.message}`
      : input.requirement.evidence
        ? `${input.requirement.message} Evidence: ${input.requirement.evidence}`
        : input.requirement.message,
    priority,
    status: "open",
    ownerUserId: snapshot.user.id,
    ownerName: snapshot.user.name,
    dueAt: new Date(Date.now() + dueHours * 60 * 60 * 1000).toISOString(),
    sourceApprovalRequirementId: input.requirement.id,
    sourceNotificationId: input.notificationId,
    createdAt: input.now,
    updatedAt: input.now
  };
}

export function localPolicyViolationWorkOrderUnit(
  snapshot: EnterpriseSnapshot,
  violation: EnterpriseSnapshot["policyViolations"][number]
): EnterpriseSnapshot["organizationUnits"][number] {
  const entityUnit =
    violation.entityType === "organization_unit" && violation.entityId
      ? snapshot.organizationUnits.find((unit) => unit.id === violation.entityId)
      : undefined;
  const districtUnit = snapshot.organizationUnits.find((unit) => unit.type === "district");
  const unit = entityUnit ?? districtUnit ?? snapshot.organizationUnits[0];

  if (!unit) {
    throw new EnterpriseApiError("Policy remediation work order scope is not configured.");
  }

  return unit;
}

export function buildLocalPolicyViolationWorkOrder(
  snapshot: EnterpriseSnapshot,
  input: {
    violation: EnterpriseSnapshot["policyViolations"][number];
    now: string;
    notificationId: string;
    note?: string;
  }
): LaunchWorkOrder {
  const unit = localPolicyViolationWorkOrderUnit(snapshot, input.violation);
  const priority: LaunchWorkOrder["priority"] =
    input.violation.severity === "critical"
      ? "urgent"
      : input.violation.severity === "warning"
        ? "high"
        : "normal";
  const dueHours = priority === "urgent" ? 24 : priority === "high" ? 48 : 72;
  const reason = input.violation.reasons.join(" ") || "Policy violation requires administrator review.";

  return {
    id: `local_launch_work_order_policy_${input.violation.id}_${Date.now()}`,
    tenantId: snapshot.tenant.id,
    organizationUnitId: unit.id,
    organizationUnitName: unit.name,
    category: "policy_remediation",
    title: `Remediate policy violation: ${input.violation.action}`,
    description: input.note?.trim()
      ? `${input.note.trim()} ${reason}`
      : `${reason} Actor: ${input.violation.actorName}. Entity: ${input.violation.entityType}${input.violation.entityId ? ` ${input.violation.entityId}` : ""}.`,
    priority,
    status: "open",
    ownerUserId: snapshot.user.id,
    ownerName: snapshot.user.name,
    dueAt: new Date(Date.now() + dueHours * 60 * 60 * 1000).toISOString(),
    sourcePolicyViolationId: input.violation.id,
    sourceNotificationId: input.notificationId,
    createdAt: input.now,
    updatedAt: input.now
  };
}

export interface RunLocalLaunchApprovalWorkOrderCreationInput {
  input?: CreateLaunchApprovalWorkOrdersInput;
  snapshot: EnterpriseSnapshot;
  auditLog: AuditLogEntry[];
  packet: LaunchEvidencePacket;
  now?: string;
  notificationIdForRequirement?: (requirementId: string) => string;
  createAuditLogEntry: (
    action: AuditLogEntry["action"],
    entityType: AuditLogEntry["entityType"],
    entityId?: string,
    metadata?: AuditLogEntry["metadata"]
  ) => AuditLogEntry;
}

export interface RunLocalLaunchApprovalWorkOrderCreationResult
  extends Omit<LaunchApprovalWorkOrderResult, "packet"> {
  auditLog: AuditLogEntry[];
}

export interface RunLocalPolicyViolationWorkOrderCreationInput {
  input?: CreatePolicyViolationWorkOrdersInput;
  snapshot: EnterpriseSnapshot;
  auditLog: AuditLogEntry[];
  now?: string;
  notificationIdForViolation?: (violationId: string) => string;
  createAuditLogEntry: (
    action: AuditLogEntry["action"],
    entityType: AuditLogEntry["entityType"],
    entityId?: string,
    metadata?: AuditLogEntry["metadata"]
  ) => AuditLogEntry;
}

export interface RunLocalPolicyViolationWorkOrderCreationResult
  extends PolicyViolationWorkOrderResult {
  auditLog: AuditLogEntry[];
}

export interface RunLocalLaunchWorkOrderSlaReviewInput {
  input?: ReviewLaunchWorkOrderSlaInput;
  snapshot: EnterpriseSnapshot;
  auditLog: AuditLogEntry[];
  nowMs?: number;
  reviewedAt?: string;
  notificationIdForEvent?: (eventType: NonNullable<ReturnType<typeof localLaunchWorkOrderSlaState>["eventType"]>) => string;
  escalationIdForWorkOrder?: (workOrderId: string) => string;
  eventIdForWorkOrder?: (
    workOrderId: string,
    eventType: NonNullable<ReturnType<typeof localLaunchWorkOrderSlaState>["eventType"]>
  ) => string;
  createAuditLogEntry: (
    action: AuditLogEntry["action"],
    entityType: AuditLogEntry["entityType"],
    entityId?: string,
    metadata?: AuditLogEntry["metadata"]
  ) => AuditLogEntry;
}

export interface RunLocalLaunchWorkOrderSlaReviewResult
  extends LaunchWorkOrderSlaReviewResult {
  auditLog: AuditLogEntry[];
}

export interface RunLocalLaunchSlaMonitorDigestRecordInput {
  input?: RunLaunchSlaMonitorInput;
  status: LaunchSlaMonitorStatus;
  snapshot: EnterpriseSnapshot;
  auditLog: AuditLogEntry[];
  policy?: LaunchOperationsPolicy;
  queue?: LaunchWorkOrderQueueSummary;
  eventsCreated?: number;
  notificationsCreated?: number;
  escalated?: number;
  note?: string;
  nowMs?: number;
  createdAt?: string;
  createAuditLogEntry: (
    action: AuditLogEntry["action"],
    entityType: AuditLogEntry["entityType"],
    entityId?: string,
    metadata?: AuditLogEntry["metadata"]
  ) => AuditLogEntry;
}

export interface RunLocalLaunchSlaMonitorDigestRecordResult
  extends LaunchSlaMonitorRunResult {
  auditLog: AuditLogEntry[];
}

export interface RunLocalLaunchSlaMonitorInput {
  input?: RunLaunchSlaMonitorInput;
  snapshot: EnterpriseSnapshot;
  auditLog: AuditLogEntry[];
  nowMs?: number;
  reviewLaunchWorkOrderSla?: (
    input: ReviewLaunchWorkOrderSlaInput
  ) => RunLocalLaunchWorkOrderSlaReviewResult | Promise<RunLocalLaunchWorkOrderSlaReviewResult>;
  createAuditLogEntry: (
    action: AuditLogEntry["action"],
    entityType: AuditLogEntry["entityType"],
    entityId?: string,
    metadata?: AuditLogEntry["metadata"]
  ) => AuditLogEntry;
}

export interface RunLocalLaunchSlaMonitorResult
  extends LaunchSlaMonitorRunResult {
  auditLog: AuditLogEntry[];
}

export function runLocalLaunchApprovalWorkOrderCreation({
  input = {},
  snapshot,
  auditLog,
  packet,
  now = new Date().toISOString(),
  notificationIdForRequirement = (requirementId) =>
    `local_notification_launch_approval_${requirementId}_${Date.now()}`,
  createAuditLogEntry
}: RunLocalLaunchApprovalWorkOrderCreationInput): RunLocalLaunchApprovalWorkOrderCreationResult {
  const openRequirementWorkOrderIds = new Set(
    snapshot.launchWorkOrders
      .filter((workOrder) => workOrder.status !== "completed" && workOrder.sourceApprovalRequirementId)
      .map((workOrder) => workOrder.sourceApprovalRequirementId)
  );
  const unmetRequirements = packet.approvalGate.requirements.filter(
    (requirement) => requirement.status !== "met"
  );
  const requirementsToCreate = unmetRequirements.filter(
    (requirement) => !openRequirementWorkOrderIds.has(requirement.id)
  );
  const skippedRequirementIds = unmetRequirements
    .filter((requirement) => openRequirementWorkOrderIds.has(requirement.id))
    .map((requirement) => requirement.id);

  if (!requirementsToCreate.length) {
    return {
      snapshot,
      auditLog,
      queue: buildLocalLaunchWorkOrderQueueSummary(snapshot),
      workOrders: [],
      skippedRequirementIds
    };
  }

  const workOrders = requirementsToCreate.map((requirement) =>
    buildLocalLaunchApprovalRequirementWorkOrder(snapshot, {
      requirement,
      now,
      notificationId: notificationIdForRequirement(requirement.id),
      note: input.note
    })
  );
  const notifications: AdminNotification[] = workOrders.map((workOrder) => ({
    id: workOrder.sourceNotificationId ?? `local_notification_launch_approval_${workOrder.id}`,
    tenantId: snapshot.tenant.id,
    category: "launch_readiness",
    severity: workOrder.priority === "urgent" ? "critical" : "warning",
    status: "unread",
    title: workOrder.title,
    message: workOrder.description,
    entityType: "launch_work_order",
    entityId: workOrder.id,
    createdAt: now
  }));
  const nextSnapshot = recomputeApprovalQueue({
    ...snapshot,
    adminNotifications: [...notifications, ...snapshot.adminNotifications],
    launchWorkOrders: [...workOrders, ...snapshot.launchWorkOrders]
  });
  const nextAuditLog = [
    createAuditLogEntry("launch.approval_work_orders.created", "enterprise", snapshot.tenant.id, {
      created: workOrders.length,
      skipped: skippedRequirementIds.length,
      approvalGateStatus: packet.approvalGate.status,
      requirementIds: requirementsToCreate.map((requirement) => requirement.id).join(",")
    }),
    ...workOrders.map((workOrder) =>
      createAuditLogEntry("launch.work_order.created", "launch_work_order", workOrder.id, {
        category: workOrder.category,
        sourceApprovalRequirementId: workOrder.sourceApprovalRequirementId ?? null,
        status: workOrder.status,
        priority: workOrder.priority,
        dueAt: workOrder.dueAt
      })
    ),
    ...auditLog
  ];

  return {
    snapshot: nextSnapshot,
    auditLog: nextAuditLog,
    queue: buildLocalLaunchWorkOrderQueueSummary(nextSnapshot),
    workOrders,
    skippedRequirementIds
  };
}

export function runLocalPolicyViolationWorkOrderCreation({
  input = {},
  snapshot,
  auditLog,
  now = new Date().toISOString(),
  notificationIdForViolation = (violationId) =>
    `local_notification_policy_remediation_${violationId}_${Date.now()}`,
  createAuditLogEntry
}: RunLocalPolicyViolationWorkOrderCreationInput): RunLocalPolicyViolationWorkOrderCreationResult {
  const requestedViolationIds = new Set(input.violationIds?.filter(Boolean) ?? []);
  const openViolations = snapshot.policyViolations.filter(
    (violation) =>
      violation.status === "open" &&
      (!requestedViolationIds.size || requestedViolationIds.has(violation.id))
  );
  const activeViolationWorkOrderIds = new Set(
    snapshot.launchWorkOrders
      .filter((workOrder) => workOrder.status !== "completed" && workOrder.sourcePolicyViolationId)
      .map((workOrder) => workOrder.sourcePolicyViolationId)
  );
  const violationsToCreate = openViolations.filter(
    (violation) => !activeViolationWorkOrderIds.has(violation.id)
  );
  const skippedViolationIds = openViolations
    .filter((violation) => activeViolationWorkOrderIds.has(violation.id))
    .map((violation) => violation.id);

  if (!violationsToCreate.length) {
    return {
      snapshot,
      auditLog,
      queue: buildLocalLaunchWorkOrderQueueSummary(snapshot),
      workOrders: [],
      skippedViolationIds
    };
  }

  const workOrders = violationsToCreate.map((violation) =>
    buildLocalPolicyViolationWorkOrder(snapshot, {
      violation,
      now,
      notificationId: notificationIdForViolation(violation.id),
      note: input.note
    })
  );
  const notifications: AdminNotification[] = workOrders.map((workOrder) => ({
    id: workOrder.sourceNotificationId ?? `local_notification_policy_remediation_${workOrder.id}`,
    tenantId: snapshot.tenant.id,
    category: "security",
    severity: workOrder.priority === "urgent" ? "critical" : "warning",
    status: "unread",
    title: workOrder.title,
    message: workOrder.description,
    entityType: "launch_work_order",
    entityId: workOrder.id,
    createdAt: now
  }));
  const nextSnapshot = recomputeApprovalQueue({
    ...snapshot,
    adminNotifications: [...notifications, ...snapshot.adminNotifications],
    launchWorkOrders: [...workOrders, ...snapshot.launchWorkOrders]
  });
  const nextAuditLog = [
    createAuditLogEntry("policy.violation.work_orders.created", "enterprise", snapshot.tenant.id, {
      created: workOrders.length,
      skipped: skippedViolationIds.length,
      violationIds: violationsToCreate.map((violation) => violation.id).join(",")
    }),
    ...workOrders.map((workOrder) =>
      createAuditLogEntry("launch.work_order.created", "launch_work_order", workOrder.id, {
        category: workOrder.category,
        sourcePolicyViolationId: workOrder.sourcePolicyViolationId ?? null,
        status: workOrder.status,
        priority: workOrder.priority,
        dueAt: workOrder.dueAt
      })
    ),
    ...auditLog
  ];

  return {
    snapshot: nextSnapshot,
    auditLog: nextAuditLog,
    queue: buildLocalLaunchWorkOrderQueueSummary(nextSnapshot),
    workOrders,
    skippedViolationIds
  };
}

const LOCAL_LAUNCH_WORK_ORDER_DUE_SOON_HOURS =
  enterpriseSnapshot.launchOperationsPolicy.dueSoonHours;
const LOCAL_LAUNCH_WORK_ORDER_ESCALATE_OVERDUE_HOURS =
  enterpriseSnapshot.launchOperationsPolicy.escalateOverdueHours;

export function localLaunchWorkOrderSlaState(
  workOrder: LaunchWorkOrder,
  now: number,
  dueSoonHours = LOCAL_LAUNCH_WORK_ORDER_DUE_SOON_HOURS,
  escalateOverdueHours = LOCAL_LAUNCH_WORK_ORDER_ESCALATE_OVERDUE_HOURS
) {
  if (workOrder.status === "completed") {
    return {
      status: "on_track" as const,
      eventType: undefined,
      message: "Completed launch work order is outside SLA review."
    };
  }

  const dueTime = new Date(workOrder.dueAt).getTime();

  if (!Number.isFinite(dueTime)) {
    return {
      status: "on_track" as const,
      eventType: undefined,
      message: "Launch work order has no valid due date."
    };
  }

  const overdueHours = (now - dueTime) / (60 * 60 * 1000);

  if (overdueHours >= escalateOverdueHours) {
    return {
      status: "breached" as const,
      eventType: "breach_escalated" as const,
      message: `${workOrder.title} breached launch SLA by ${Math.floor(overdueHours)} hour(s).`
    };
  }

  if (dueTime < now) {
    return {
      status: "overdue" as const,
      eventType: "overdue" as const,
      message: `${workOrder.title} is overdue for launch operations.`
    };
  }

  if (dueTime <= now + dueSoonHours * 60 * 60 * 1000) {
    return {
      status: "due_soon" as const,
      eventType: "due_soon" as const,
      message: `${workOrder.title} is due within ${dueSoonHours} hour(s).`
    };
  }

  return {
    status: "on_track" as const,
    eventType: undefined,
    message: `${workOrder.title} is on track.`
  };
}

export function buildLocalLaunchWorkOrderQueueSummary(
  snapshot: EnterpriseSnapshot,
  now = Date.now(),
  generatedAt = new Date().toISOString()
): LaunchWorkOrderQueueSummary {
  const policy = normalizeLocalLaunchOperationsPolicy(snapshot.launchOperationsPolicy);
  const activeWorkOrders = snapshot.launchWorkOrders.filter(
    (workOrder) => workOrder.status !== "completed"
  );
  const workOrdersWithSla = snapshot.launchWorkOrders.map((workOrder) => ({
    ...workOrder,
    slaStatus: localLaunchWorkOrderSlaState(
      workOrder,
      now,
      policy.dueSoonHours,
      policy.escalateOverdueHours
    ).status
  }));
  const activeWorkOrdersWithSla = workOrdersWithSla.filter(
    (workOrder) => workOrder.status !== "completed"
  );
  const workOrders = workOrdersWithSla
    .slice()
    .sort((a, b) => {
      const statusRank = { blocked: 0, open: 1, in_progress: 2, completed: 3 };
      const priorityRank = { urgent: 0, high: 1, normal: 2 };
      const statusDelta = statusRank[a.status] - statusRank[b.status];

      if (statusDelta !== 0) {
        return statusDelta;
      }

      const priorityDelta = priorityRank[a.priority] - priorityRank[b.priority];

      if (priorityDelta !== 0) {
        return priorityDelta;
      }

      return new Date(a.dueAt).getTime() - new Date(b.dueAt).getTime();
    });
  const openDurations = activeWorkOrders
    .map((workOrder) => now - new Date(workOrder.createdAt).getTime())
    .filter((duration) => Number.isFinite(duration) && duration >= 0);

  return {
    tenantId: snapshot.tenant.id,
    generatedAt,
    visibleScope: "tenant",
    canManageAll: true,
    total: snapshot.launchWorkOrders.length,
    open: snapshot.launchWorkOrders.filter((workOrder) => workOrder.status === "open").length,
    inProgress: snapshot.launchWorkOrders.filter((workOrder) => workOrder.status === "in_progress").length,
    blocked: snapshot.launchWorkOrders.filter((workOrder) => workOrder.status === "blocked").length,
    completed: snapshot.launchWorkOrders.filter((workOrder) => workOrder.status === "completed").length,
    overdue: activeWorkOrders.filter((workOrder) => new Date(workOrder.dueAt).getTime() < now).length,
    dueSoon: activeWorkOrdersWithSla.filter((workOrder) => workOrder.slaStatus === "due_soon").length,
    breached: activeWorkOrdersWithSla.filter((workOrder) => workOrder.slaStatus === "breached").length,
    urgent: activeWorkOrders.filter((workOrder) => workOrder.priority === "urgent").length,
    unassigned: activeWorkOrders.filter((workOrder) => !workOrder.ownerUserId).length,
    assignedToMe: activeWorkOrders.filter((workOrder) => workOrder.ownerUserId === snapshot.user.id).length,
    averageHoursOpen: openDurations.length
      ? Math.round(openDurations.reduce((sum, duration) => sum + duration, 0) / openDurations.length / 36_000) / 100
      : 0,
    maxEscalationLevel: Math.max(0, ...workOrdersWithSla.map((workOrder) => workOrder.escalationLevel ?? 0)),
    slaReviewRecommended: activeWorkOrdersWithSla.some((workOrder) =>
      ["due_soon", "overdue", "breached"].includes(workOrder.slaStatus ?? "on_track")
    ),
    workOrders
  };
}

export function runLocalLaunchWorkOrderSlaReview({
  input = {},
  snapshot,
  auditLog,
  nowMs = Date.now(),
  reviewedAt = new Date(nowMs).toISOString(),
  notificationIdForEvent = (eventType) => `local_notification_launch_sla_${eventType}_${Date.now()}`,
  escalationIdForWorkOrder = () => `local_launch_sla_escalation_${Date.now()}`,
  eventIdForWorkOrder = (_workOrderId, eventType) => `local_launch_sla_event_${eventType}_${Date.now()}`,
  createAuditLogEntry
}: RunLocalLaunchWorkOrderSlaReviewInput): RunLocalLaunchWorkOrderSlaReviewResult {
  const policy = normalizeLocalLaunchOperationsPolicy(snapshot.launchOperationsPolicy);
  const dueSoonHours = input.dueSoonHours ?? policy.dueSoonHours;
  const escalateOverdueHours = input.escalateOverdueHours ?? policy.escalateOverdueHours;
  const notifications: AdminNotification[] = [];
  let eventsCreated = 0;
  let escalated = 0;
  const nextLaunchWorkOrders = snapshot.launchWorkOrders.map((workOrder) => {
    const slaState = localLaunchWorkOrderSlaState(
      workOrder,
      nowMs,
      dueSoonHours,
      escalateOverdueHours
    );
    const alreadyRecorded =
      !slaState.eventType ||
      hasLocalLaunchWorkOrderSlaEventForDueAt(
        workOrder,
        slaState.eventType,
        workOrder.dueAt
      );
    let notificationId: string | undefined;
    let escalationEvent: NonNullable<LaunchWorkOrder["escalationHistory"]>[number] | undefined;

    const shouldNotify =
      !alreadyRecorded &&
      slaState.eventType &&
      ((slaState.eventType === "due_soon" && policy.notifyOnDueSoon) ||
        (slaState.eventType !== "due_soon" && policy.notifyOnOverdue));

    if (shouldNotify && slaState.eventType) {
      const severity =
        slaState.eventType === "breach_escalated"
          ? "critical"
          : slaState.eventType === "overdue"
            ? "warning"
            : "info";
      const notification: AdminNotification = {
        id: notificationIdForEvent(slaState.eventType),
        tenantId: snapshot.tenant.id,
        category: "launch_readiness",
        severity,
        status: "unread",
        title:
          slaState.eventType === "breach_escalated"
            ? `Launch SLA breached: ${workOrder.title}`
            : slaState.eventType === "overdue"
              ? `Launch work order overdue: ${workOrder.title}`
              : `Launch work order due soon: ${workOrder.title}`,
        message: input.note?.trim() || slaState.message,
        entityType: "launch_work_order",
        entityId: workOrder.id,
        createdAt: reviewedAt
      };
      notifications.push(notification);
      notificationId = notification.id;
    }

    if (!alreadyRecorded && slaState.eventType) {
      eventsCreated += 1;
    }

    if (!alreadyRecorded && slaState.eventType === "breach_escalated") {
      escalated += 1;
      escalationEvent = {
        id: escalationIdForWorkOrder(workOrder.id),
        level: (workOrder.escalationLevel ?? 0) + 1,
        actorId: snapshot.user.id,
        actorName: snapshot.user.name,
        reason: input.note?.trim() || slaState.message,
        notificationId,
        createdAt: reviewedAt
      };
    }

    return {
      ...workOrder,
      slaStatus: slaState.status,
      slaBreachedAt:
        slaState.status === "breached"
          ? workOrder.slaBreachedAt ?? reviewedAt
          : workOrder.slaBreachedAt,
      slaEvents:
        !alreadyRecorded && slaState.eventType
          ? [
              {
                id: eventIdForWorkOrder(workOrder.id, slaState.eventType),
                type: slaState.eventType,
                actorId: snapshot.user.id,
                actorName: snapshot.user.name,
                message: input.note?.trim() || slaState.message,
                nextDueAt: workOrder.dueAt,
                notificationId,
                createdAt: reviewedAt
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
          ? reviewedAt
          : workOrder.updatedAt
    };
  });
  const nextSnapshot = recomputeApprovalQueue({
    ...snapshot,
    launchWorkOrders: nextLaunchWorkOrders,
    adminNotifications: notifications.length
      ? [...notifications, ...snapshot.adminNotifications]
      : snapshot.adminNotifications
  });
  const nextAuditLog = [
    createAuditLogEntry("launch.work_order.sla_reviewed", "enterprise", snapshot.tenant.id, {
      dueSoonHours,
      escalateOverdueHours,
      autoReviewEnabled: policy.autoReviewEnabled,
      notifyOnDueSoon: policy.notifyOnDueSoon,
      notifyOnOverdue: policy.notifyOnOverdue,
      eventsCreated,
      notificationsCreated: notifications.length,
      escalated
    }),
    ...auditLog
  ];

  return {
    snapshot: nextSnapshot,
    auditLog: nextAuditLog,
    queue: buildLocalLaunchWorkOrderQueueSummary(nextSnapshot, nowMs, reviewedAt),
    reviewedAt,
    eventsCreated,
    notificationsCreated: notifications.length,
    escalated
  };
}

export function hasLocalLaunchWorkOrderSlaEventForDueAt(
  workOrder: LaunchWorkOrder,
  eventType: "due_soon" | "overdue" | "breach_escalated",
  dueAt: string
) {
  return Boolean(
    workOrder.slaEvents?.some((event) => event.type === eventType && event.nextDueAt === dueAt)
  );
}

export function localLaunchSlaMonitorRecommendedActions(
  queue: LaunchWorkOrderQueueSummary,
  status: LaunchSlaMonitorStatus
): string[] {
  if (status === "skipped") {
    return ["Enable launch SLA auto review before scheduled monitoring can run."];
  }

  if (status === "failed") {
    return [
      "Review the failed server-side launch SLA monitor digest before retrying.",
      "Reduce monitor scope or raise the backend timeout budget through controlled configuration."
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

export function localLaunchSlaMonitorWorkOrderIds(queue: LaunchWorkOrderQueueSummary): string[] {
  return queue.workOrders
    .filter(
      (workOrder) =>
        workOrder.status !== "completed" &&
        ["due_soon", "overdue", "breached"].includes(workOrder.slaStatus ?? "on_track")
    )
    .slice(0, 50)
    .map((workOrder) => workOrder.id);
}

export function buildLocalLaunchSlaMonitorDigest(
  snapshot: EnterpriseSnapshot,
  input: {
    trigger: "manual" | "scheduled";
    status: LaunchSlaMonitorStatus;
    policy: LaunchOperationsPolicy;
    queue: LaunchWorkOrderQueueSummary;
    eventsCreated: number;
    notificationsCreated: number;
    escalated: number;
    note?: string;
    createdAt: string;
  }
): LaunchSlaMonitorDigest {
  const skipped = input.status === "skipped" || input.status === "failed";

  return {
    id: `local_launch_sla_digest_${Date.now()}`,
    tenantId: snapshot.tenant.id,
    trigger: input.trigger,
    status: input.status,
    actorId: snapshot.user.id,
    actorName: snapshot.user.name,
    policy: input.policy,
    dueSoon: input.queue.dueSoon,
    overdue: input.queue.overdue,
    breached: input.queue.breached,
    eventsCreated: input.eventsCreated,
    notificationsCreated: input.notificationsCreated,
    escalated: input.escalated,
    workOrderIds: skipped ? [] : localLaunchSlaMonitorWorkOrderIds(input.queue),
    note: input.note,
    recommendedActions: localLaunchSlaMonitorRecommendedActions(input.queue, input.status),
    createdAt: input.createdAt
  };
}

export function runLocalLaunchSlaMonitorDigestRecord({
  input = {},
  status,
  snapshot,
  auditLog,
  policy = normalizeLocalLaunchOperationsPolicy(snapshot.launchOperationsPolicy),
  queue,
  eventsCreated = 0,
  notificationsCreated = 0,
  escalated = 0,
  note,
  nowMs,
  createdAt = new Date(nowMs ?? Date.now()).toISOString(),
  createAuditLogEntry
}: RunLocalLaunchSlaMonitorDigestRecordInput): RunLocalLaunchSlaMonitorDigestRecordResult {
  const trigger = input.trigger ?? "manual";
  const digestQueue = queue ?? buildLocalLaunchWorkOrderQueueSummary(snapshot, nowMs, createdAt);
  const digest = buildLocalLaunchSlaMonitorDigest(snapshot, {
    trigger,
    status,
    policy,
    queue: digestQueue,
    eventsCreated,
    notificationsCreated,
    escalated,
    note:
      note ??
      input.note?.trim() ??
      (status === "skipped" ? "Launch SLA auto review is paused." : undefined),
    createdAt
  });
  const nextSnapshot = withEnterpriseSnapshotDefaults({
    ...snapshot,
    launchSlaDigests: [digest, ...snapshot.launchSlaDigests].slice(0, 50)
  });
  const nextAuditLog = [
    createAuditLogEntry("launch.sla_monitor.run", "enterprise", nextSnapshot.tenant.id, {
      trigger,
      status: digest.status,
      dueSoon: digest.dueSoon,
      overdue: digest.overdue,
      breached: digest.breached,
      eventsCreated: digest.eventsCreated,
      notificationsCreated: digest.notificationsCreated,
      escalated: digest.escalated,
      workOrderCount: digest.workOrderIds.length
    }),
    ...auditLog
  ];

  return {
    snapshot: nextSnapshot,
    auditLog: nextAuditLog,
    queue: buildLocalLaunchWorkOrderQueueSummary(nextSnapshot, nowMs, createdAt),
    digest
  };
}

export async function runLocalLaunchSlaMonitor({
  input = {},
  snapshot,
  auditLog,
  nowMs,
  reviewLaunchWorkOrderSla,
  createAuditLogEntry
}: RunLocalLaunchSlaMonitorInput): Promise<RunLocalLaunchSlaMonitorResult> {
  const trigger = input.trigger ?? "manual";
  const policy = normalizeLocalLaunchOperationsPolicy(snapshot.launchOperationsPolicy);
  const note = input.note?.trim() || undefined;
  const monitorInput: RunLaunchSlaMonitorInput = note ? { trigger, note } : { trigger };
  const createdAt = new Date(nowMs ?? Date.now()).toISOString();

  if (trigger === "scheduled" && !policy.autoReviewEnabled) {
    return runLocalLaunchSlaMonitorDigestRecord({
      input: monitorInput,
      status: "skipped",
      snapshot,
      auditLog,
      policy,
      queue: buildLocalLaunchWorkOrderQueueSummary(snapshot, nowMs, createdAt),
      note: note ?? "Launch SLA auto review is paused.",
      nowMs,
      createdAt,
      createAuditLogEntry
    });
  }

  const reviewResult = await (
    reviewLaunchWorkOrderSla ??
    ((reviewInput: ReviewLaunchWorkOrderSlaInput) =>
      runLocalLaunchWorkOrderSlaReview({
        input: reviewInput,
        snapshot,
        auditLog,
        nowMs,
        createAuditLogEntry
      }))
  )({
    dueSoonHours: policy.dueSoonHours,
    escalateOverdueHours: policy.escalateOverdueHours,
    note: note ?? "Launch SLA monitor reviewed work orders."
  });

  return runLocalLaunchSlaMonitorDigestRecord({
    input: monitorInput,
    status: "completed",
    snapshot: reviewResult.snapshot,
    auditLog: reviewResult.auditLog,
    policy,
    queue: reviewResult.queue,
    eventsCreated: reviewResult.eventsCreated,
    notificationsCreated: reviewResult.notificationsCreated,
    escalated: reviewResult.escalated,
    note,
    nowMs,
    createdAt: reviewResult.reviewedAt,
    createAuditLogEntry
  });
}
