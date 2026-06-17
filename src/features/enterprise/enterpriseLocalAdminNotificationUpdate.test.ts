import { describe, expect, it } from "vitest";
import { recomputeApprovalQueue } from "./enterpriseLocalLaunchReadiness";
import { runLocalAdminNotificationUpdate } from "./enterpriseLocalAdminNotificationUpdate";
import { enterpriseSnapshot } from "./mockEnterpriseData";
import type {
  AuditLogEntry,
  EnterpriseSnapshot
} from "./types";

const now = "2026-06-18T04:00:00.000Z";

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

describe("enterprise local admin notification update", () => {
  it("marks notifications read without replacing existing read timestamps", () => {
    const baseSnapshot = snapshot();
    baseSnapshot.adminNotifications[0] = {
      ...baseSnapshot.adminNotifications[0],
      readAt: "2026-06-17T01:00:00.000Z"
    };
    const result = runLocalAdminNotificationUpdate({
      input: {
        id: "notification_review_approval_001",
        status: "read"
      },
      snapshot: baseSnapshot,
      auditLog: [],
      now,
      createAuditLogEntry: auditEntry,
      recomputeSnapshot: recomputeApprovalQueue
    });
    const notification = result.snapshot.adminNotifications.find(
      (item) => item.id === "notification_review_approval_001"
    );

    expect(notification).toMatchObject({
      status: "read",
      readAt: "2026-06-17T01:00:00.000Z"
    });
    expect(result.auditLog[0]).toMatchObject({
      action: "admin.notification.updated",
      entityType: "notification",
      entityId: "notification_review_approval_001",
      metadata: {
        status: "read"
      }
    });
  });

  it("resolves notifications with resolved timestamp and audit ordering", () => {
    const previousAudit = auditEntry("data.export.requested", "data_export", "export_test");
    const result = runLocalAdminNotificationUpdate({
      input: {
        id: "notification_roster_sync_ready",
        status: "resolved"
      },
      snapshot: snapshot(),
      auditLog: [previousAudit],
      now,
      createAuditLogEntry: auditEntry,
      recomputeSnapshot: recomputeApprovalQueue
    });
    const notification = result.snapshot.adminNotifications.find(
      (item) => item.id === "notification_roster_sync_ready"
    );

    expect(notification).toMatchObject({
      status: "resolved",
      resolvedAt: now
    });
    expect(result.auditLog.map((entry) => entry.action)).toEqual([
      "admin.notification.updated",
      "data.export.requested"
    ]);
  });
});
