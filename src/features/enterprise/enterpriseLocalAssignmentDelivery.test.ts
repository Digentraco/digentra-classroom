import { describe, expect, it } from "vitest";
import { EnterpriseApiError } from "./enterpriseApiErrors";
import { runLocalAssignmentDeliveryUpdate } from "./enterpriseLocalAssignmentDelivery";
import { enterpriseSnapshot } from "./mockEnterpriseData";
import {
  Assignment,
  AuditLogEntry,
  EnterpriseSnapshot
} from "./types";

const now = "2026-06-16T16:00:00.000Z";
const currentTimeMs = new Date(now).getTime();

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

function readyDraftAssignment(): Assignment {
  const base = structuredClone(enterpriseSnapshot.assignments[0]);
  const resource = structuredClone(enterpriseSnapshot.templates[0].resource);

  return {
    ...base,
    id: "assign_ready_to_publish",
    status: "draft",
    deliveryStatus: "ready",
    studentVisible: false,
    deliveredAt: undefined,
    closedAt: undefined,
    lastReminderAt: undefined,
    deliveryNote: undefined,
    approvalStatus: "approved",
    resource,
    dueAt: "2026-06-20T15:00:00.000Z"
  };
}

describe("enterprise local assignment delivery", () => {
  it("publishes ready draft assignments and records delivery audit evidence", () => {
    const baseSnapshot = snapshot();
    baseSnapshot.assignments = [readyDraftAssignment()];

    const result = runLocalAssignmentDeliveryUpdate({
      input: {
        assignmentId: "assign_ready_to_publish",
        action: "publish",
        note: "Ready for Monday classroom delivery."
      },
      snapshot: baseSnapshot,
      auditLog: [],
      now,
      currentTimeMs,
      createAuditLogEntry: auditEntry
    });
    const assignment = result.snapshot.assignments[0];

    expect(assignment).toMatchObject({
      id: "assign_ready_to_publish",
      status: "assigned",
      deliveryStatus: "delivered",
      studentVisible: true,
      deliveredAt: now,
      deliveryNote: "Ready for Monday classroom delivery."
    });
    expect(assignment.deliveryReadiness).toMatchObject({
      status: "delivered",
      studentVisible: true,
      blockers: []
    });
    expect(result.auditLog[0]).toMatchObject({
      action: "assignment.delivery.updated",
      entityType: "assignment",
      entityId: "assign_ready_to_publish",
      metadata: {
        action: "publish",
        note: "Ready for Monday classroom delivery."
      }
    });
  });

  it("closes delivered assignments and hides them from students", () => {
    const result = runLocalAssignmentDeliveryUpdate({
      input: {
        assignmentId: "assign_001",
        action: "close"
      },
      snapshot: snapshot(),
      auditLog: [],
      now,
      currentTimeMs,
      createAuditLogEntry: auditEntry
    });
    const assignment = result.snapshot.assignments.find((item) => item.id === "assign_001");

    expect(assignment).toMatchObject({
      status: "closed",
      deliveryStatus: "closed",
      studentVisible: false,
      closedAt: now
    });
    expect(assignment?.deliveryReadiness).toMatchObject({
      status: "closed",
      studentVisible: false
    });
  });

  it("sends reminders only for delivered assignments", () => {
    const reminderResult = runLocalAssignmentDeliveryUpdate({
      input: {
        assignmentId: "assign_001",
        action: "remind",
        note: "Reminder before Friday."
      },
      snapshot: snapshot(),
      auditLog: [],
      now,
      currentTimeMs,
      createAuditLogEntry: auditEntry
    });
    const remindedAssignment = reminderResult.snapshot.assignments.find((item) => item.id === "assign_001");

    expect(remindedAssignment).toMatchObject({
      lastReminderAt: now,
      deliveryNote: "Reminder before Friday."
    });
    expect(reminderResult.auditLog[0]).toMatchObject({
      action: "assignment.reminder.sent",
      metadata: {
        action: "remind",
        note: "Reminder before Friday."
      }
    });

    expect(() =>
      runLocalAssignmentDeliveryUpdate({
        input: {
          assignmentId: "assign_002",
          action: "remind"
        },
        snapshot: snapshot(),
        auditLog: [],
        now,
        currentTimeMs,
        createAuditLogEntry: auditEntry
      })
    ).toThrow("Assignment must be delivered before reminders can be sent.");
  });

  it("rejects missing and not-ready assignment delivery attempts", () => {
    expect(() =>
      runLocalAssignmentDeliveryUpdate({
        input: {
          assignmentId: "missing_assignment",
          action: "publish"
        },
        snapshot: snapshot(),
        auditLog: [],
        now,
        currentTimeMs,
        createAuditLogEntry: auditEntry
      })
    ).toThrow(EnterpriseApiError);
    expect(() =>
      runLocalAssignmentDeliveryUpdate({
        input: {
          assignmentId: "assign_002",
          action: "publish"
        },
        snapshot: snapshot(),
        auditLog: [],
        now,
        currentTimeMs,
        createAuditLogEntry: auditEntry
      })
    ).toThrow("Assignment is not ready for student delivery:");
  });
});
