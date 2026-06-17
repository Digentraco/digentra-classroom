import type {
  AuditLogEntry,
  EnterpriseSnapshot,
  UpdateAdminNotificationInput
} from "./types";

export interface RunLocalAdminNotificationUpdateInput {
  input: UpdateAdminNotificationInput;
  snapshot: EnterpriseSnapshot;
  auditLog: AuditLogEntry[];
  now?: string;
  createAuditLogEntry: (
    action: AuditLogEntry["action"],
    entityType: AuditLogEntry["entityType"],
    entityId?: string,
    metadata?: AuditLogEntry["metadata"]
  ) => AuditLogEntry;
  recomputeSnapshot: (snapshot: EnterpriseSnapshot) => EnterpriseSnapshot;
}

export interface RunLocalAdminNotificationUpdateResult {
  snapshot: EnterpriseSnapshot;
  auditLog: AuditLogEntry[];
}

export function runLocalAdminNotificationUpdate({
  input,
  snapshot,
  auditLog,
  now = new Date().toISOString(),
  createAuditLogEntry,
  recomputeSnapshot
}: RunLocalAdminNotificationUpdateInput): RunLocalAdminNotificationUpdateResult {
  return {
    snapshot: recomputeSnapshot({
      ...snapshot,
      adminNotifications: snapshot.adminNotifications.map((notification) =>
        notification.id === input.id
          ? {
              ...notification,
              status: input.status,
              readAt: input.status === "read" ? notification.readAt ?? now : notification.readAt,
              resolvedAt: input.status === "resolved" ? now : notification.resolvedAt
            }
          : notification
      )
    }),
    auditLog: [
      createAuditLogEntry("admin.notification.updated", "notification", input.id, {
        status: input.status
      }),
      ...auditLog
    ]
  };
}
