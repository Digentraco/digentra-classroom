import { EnterpriseApiError } from "./enterpriseApiErrors";
import { localOrganizationScopeIds } from "./enterpriseLocalIdentityReadiness";
import { recomputeApprovalQueue } from "./enterpriseLocalLaunchReadiness";
import {
  AuditLogEntry,
  EnterpriseSnapshot,
  UpdateLaunchWorkOrderInput
} from "./types";

export interface RunLocalLaunchWorkOrderUpdateInput {
  input: UpdateLaunchWorkOrderInput;
  snapshot: EnterpriseSnapshot;
  auditLog: AuditLogEntry[];
  now?: string;
  createAuditLogEntry: (
    action: AuditLogEntry["action"],
    entityType: AuditLogEntry["entityType"],
    entityId?: string,
    metadata?: AuditLogEntry["metadata"]
  ) => AuditLogEntry;
}

export interface RunLocalLaunchWorkOrderUpdateResult {
  snapshot: EnterpriseSnapshot;
  auditLog: AuditLogEntry[];
}

export function runLocalLaunchWorkOrderUpdate({
  input,
  snapshot,
  auditLog,
  now = new Date().toISOString(),
  createAuditLogEntry
}: RunLocalLaunchWorkOrderUpdateInput): RunLocalLaunchWorkOrderUpdateResult {
  if (
    input.status === undefined &&
    input.priority === undefined &&
    input.ownerUserId === undefined &&
    input.dueAt === undefined
  ) {
    throw new EnterpriseApiError(
      "Launch work-order updates require status, priority, owner, or due date change."
    );
  }

  const workOrder = snapshot.launchWorkOrders.find((item) => item.id === input.id);

  if (!workOrder) {
    throw new EnterpriseApiError("Launch work order was not found.");
  }

  const linkedPolicyViolation = workOrder.sourcePolicyViolationId
    ? snapshot.policyViolations.find((violation) => violation.id === workOrder.sourcePolicyViolationId)
    : undefined;
  const shouldResolvePolicyViolation =
    input.status === "completed" &&
    Boolean(linkedPolicyViolation) &&
    linkedPolicyViolation?.status !== "resolved";
  const policyResolutionNote = input.note?.trim();

  if (input.status === "completed" && workOrder.sourcePolicyViolationId && !linkedPolicyViolation) {
    throw new EnterpriseApiError("Linked policy violation was not found.");
  }

  if (shouldResolvePolicyViolation && !policyResolutionNote) {
    throw new EnterpriseApiError(
      "Policy remediation work orders require a completion note before resolving the linked violation."
    );
  }

  const ownerChangeRequested = input.ownerUserId !== undefined || input.ownerName !== undefined;

  if (ownerChangeRequested && !input.ownerUserId) {
    throw new EnterpriseApiError("Owner assignment requires a known enterprise user id.");
  }

  const targetOwner =
    input.ownerUserId === snapshot.user.id
      ? {
          id: snapshot.user.id,
          name: snapshot.user.name,
          organizationUnitId: undefined,
          status: "active" as const
        }
      : input.ownerUserId
        ? snapshot.teachers.find((teacher) => teacher.id === input.ownerUserId)
        : undefined;

  if (ownerChangeRequested && !targetOwner) {
    throw new EnterpriseApiError("Launch work order owner was not found.");
  }

  if (targetOwner && targetOwner.status !== "active") {
    throw new EnterpriseApiError("Inactive users cannot own launch work orders.");
  }

  if (targetOwner?.organizationUnitId) {
    const targetScopeIds = localOrganizationScopeIds(snapshot, targetOwner.organizationUnitId);

    if (!targetScopeIds.has(workOrder.organizationUnitId)) {
      throw new EnterpriseApiError(
        "Launch work order owner must belong to the work order organization scope."
      );
    }
  }

  const escalationNotification: EnterpriseSnapshot["adminNotifications"][number] | undefined =
    input.status === "blocked" && workOrder.status !== "blocked"
      ? {
          id: `local_notification_launch_work_order_blocked_${Date.now()}`,
          tenantId: snapshot.tenant.id,
          category: "launch_readiness",
          severity: "critical",
          status: "unread",
          title: `Launch work order blocked: ${workOrder.title}`,
          message:
            input.note?.trim() ||
            `${workOrder.organizationUnitName} has a blocked launch work order that needs escalation.`,
          entityType: "launch_work_order",
          entityId: workOrder.id,
          createdAt: now
        }
      : undefined;
  const assignmentEvent =
    ownerChangeRequested && targetOwner
      ? {
          id: `local_launch_assignment_${Date.now()}`,
          actorId: snapshot.user.id,
          actorName: snapshot.user.name,
          previousOwnerUserId: workOrder.ownerUserId,
          previousOwnerName: workOrder.ownerName,
          nextOwnerUserId: targetOwner.id,
          nextOwnerName: targetOwner.name,
          note: input.note?.trim() || undefined,
          createdAt: now
        }
      : undefined;
  const escalationEvent =
    escalationNotification
      ? {
          id: `local_launch_escalation_${Date.now()}`,
          level: (workOrder.escalationLevel ?? 0) + 1,
          actorId: snapshot.user.id,
          actorName: snapshot.user.name,
          reason:
            input.note?.trim() ||
            `${workOrder.organizationUnitName} has a blocked launch work order.`,
          notificationId: escalationNotification.id,
          createdAt: now
        }
      : undefined;
  const nextSnapshot = recomputeApprovalQueue({
    ...snapshot,
    policyViolations: shouldResolvePolicyViolation && linkedPolicyViolation
      ? snapshot.policyViolations.map((violation) =>
          violation.id === linkedPolicyViolation.id
            ? {
                ...violation,
                status: "resolved" as const,
                resolvedAt: now,
                resolvedBy: snapshot.user.name,
                resolutionNote: `${policyResolutionNote} Remediated through work order ${workOrder.id}.`
              }
            : violation
        )
      : snapshot.policyViolations,
    launchWorkOrders: snapshot.launchWorkOrders.map((item) =>
      item.id === input.id
        ? {
            ...item,
            status: input.status ?? item.status,
            priority: input.priority ?? item.priority,
            ownerUserId: targetOwner?.id ?? item.ownerUserId,
            ownerName: targetOwner?.name ?? item.ownerName,
            dueAt: input.dueAt ?? item.dueAt,
            assignmentHistory: assignmentEvent
              ? [assignmentEvent, ...(item.assignmentHistory ?? [])]
              : item.assignmentHistory,
            escalationLevel: escalationEvent?.level ?? item.escalationLevel,
            escalationHistory: escalationEvent
              ? [escalationEvent, ...(item.escalationHistory ?? [])]
              : item.escalationHistory,
            updatedAt: now,
            completedAt:
              input.status === undefined
                ? item.completedAt
                : input.status === "completed"
                  ? now
                  : undefined
          }
        : item
    ),
    adminNotifications: escalationNotification
      ? [escalationNotification, ...snapshot.adminNotifications]
      : snapshot.adminNotifications
  });

  return {
    snapshot: nextSnapshot,
    auditLog: [
      createAuditLogEntry("launch.work_order.updated", "launch_work_order", input.id, {
        previousStatus: workOrder.status,
        status: input.status ?? workOrder.status,
        priority: input.priority ?? workOrder.priority,
        ownerName: targetOwner?.name ?? workOrder.ownerName ?? null,
        dueAt: input.dueAt ?? workOrder.dueAt,
        note: input.note?.trim() || null,
        escalationNotificationId: escalationNotification?.id ?? null,
        assignmentEventId: assignmentEvent?.id ?? null,
        escalationLevel: escalationEvent?.level ?? workOrder.escalationLevel ?? 0,
        sourcePolicyViolationId: workOrder.sourcePolicyViolationId ?? null,
        policyViolationResolved: shouldResolvePolicyViolation
      }),
      ...(shouldResolvePolicyViolation && linkedPolicyViolation
        ? [
            createAuditLogEntry("policy.violation.resolved", "policy_violation", linkedPolicyViolation.id, {
              status: "resolved",
              resolutionNote: policyResolutionNote || null,
              sourceWorkOrderId: workOrder.id
            })
          ]
        : []),
      ...auditLog
    ]
  };
}
