import { EnterpriseApiError } from "./enterpriseApiErrors";
import { buildLocalAssignmentReadiness } from "./enterpriseLocalAssignmentReadiness";
import { evaluateOperationalPolicyGate } from "./policyGate";
import {
  Assignment,
  AuditLogEntry,
  EnterpriseSnapshot,
  UpdateAssignmentDeliveryInput
} from "./types";

export interface RunLocalAssignmentDeliveryUpdateInput {
  input: UpdateAssignmentDeliveryInput;
  snapshot: EnterpriseSnapshot;
  auditLog: AuditLogEntry[];
  now?: string;
  currentTimeMs?: number;
  createAuditLogEntry: (
    action: AuditLogEntry["action"],
    entityType: AuditLogEntry["entityType"],
    entityId?: string,
    metadata?: AuditLogEntry["metadata"]
  ) => AuditLogEntry;
}

export interface RunLocalAssignmentDeliveryUpdateResult {
  snapshot: EnterpriseSnapshot;
  auditLog: AuditLogEntry[];
}

export function runLocalAssignmentDeliveryUpdate({
  input,
  snapshot,
  auditLog,
  now = new Date().toISOString(),
  currentTimeMs = Date.now(),
  createAuditLogEntry
}: RunLocalAssignmentDeliveryUpdateInput): RunLocalAssignmentDeliveryUpdateResult {
  const assignment = snapshot.assignments.find((item) => item.id === input.assignmentId);

  if (!assignment) {
    throw new EnterpriseApiError("Assignment was not found.");
  }

  const readiness = buildLocalAssignmentReadiness(snapshot, assignment, currentTimeMs);
  const complianceGate = evaluateOperationalPolicyGate(snapshot, {
    label: "assignment delivery",
    actions: ["assignment.deliver"],
    entityType: "assignment",
    entityId: assignment.id
  });

  if (input.action === "publish" && complianceGate.blocked) {
    throw new EnterpriseApiError(
      `${complianceGate.summary} Resolve or acknowledge policy violations before continuing.`
    );
  }

  if (input.action === "publish" && readiness.blockers.length) {
    throw new EnterpriseApiError(
      `Assignment is not ready for student delivery: ${readiness.blockers.join(" ")}`
    );
  }

  if (input.action === "remind" && !assignment.studentVisible) {
    throw new EnterpriseApiError("Assignment must be delivered before reminders can be sent.");
  }

  const nextSnapshot = {
    ...snapshot,
    assignments: snapshot.assignments.map((item) => {
      if (item.id !== input.assignmentId) {
        return item;
      }

      const nextAssignment = {
        ...item,
        status:
          input.action === "close"
            ? "closed" as const
            : input.action === "publish" && item.status === "draft"
              ? "assigned" as const
              : item.status,
        deliveryStatus:
          input.action === "publish"
            ? "delivered" as const
            : input.action === "close"
              ? "closed" as const
              : item.deliveryStatus,
        studentVisible:
          input.action === "publish" ? true : input.action === "close" ? false : item.studentVisible,
        deliveredAt: input.action === "publish" ? item.deliveredAt ?? now : item.deliveredAt,
        closedAt: input.action === "close" ? now : item.closedAt,
        lastReminderAt: input.action === "remind" ? now : item.lastReminderAt,
        deliveryNote: input.note?.trim() || item.deliveryNote
      } as Assignment;
      const deliveryReadiness = buildLocalAssignmentReadiness(snapshot, nextAssignment, currentTimeMs);

      return {
        ...nextAssignment,
        deliveryReadiness:
          input.action === "close"
            ? {
                ...deliveryReadiness,
                status: "closed" as const,
                studentVisible: false
              }
            : deliveryReadiness,
        deliveryStatus:
          input.action === "close"
            ? "closed" as const
            : input.action === "publish"
              ? "delivered" as const
              : deliveryReadiness.status,
        studentVisible: input.action === "close" ? false : deliveryReadiness.studentVisible
      };
    })
  };
  const nextAuditLog = [
    createAuditLogEntry(
      input.action === "remind" ? "assignment.reminder.sent" : "assignment.delivery.updated",
      "assignment",
      input.assignmentId,
      {
        action: input.action,
        note: input.note?.trim() || null
      }
    ),
    ...auditLog
  ];

  return {
    snapshot: nextSnapshot,
    auditLog: nextAuditLog
  };
}
