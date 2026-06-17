import {
  normalizeLocalLaunchOperationsPolicy,
  withEnterpriseSnapshotDefaults
} from "./enterpriseLocalSnapshotDefaults";
import type {
  AuditLogEntry,
  EnterpriseSnapshot,
  UpdateLaunchOperationsPolicyInput
} from "./types";

export interface RunLocalLaunchOperationsPolicyUpdateInput {
  input: UpdateLaunchOperationsPolicyInput;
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

export interface RunLocalLaunchOperationsPolicyUpdateResult {
  snapshot: EnterpriseSnapshot;
  auditLog: AuditLogEntry[];
}

export function runLocalLaunchOperationsPolicyUpdate({
  input,
  snapshot,
  auditLog,
  now = new Date().toISOString(),
  createAuditLogEntry
}: RunLocalLaunchOperationsPolicyUpdateInput): RunLocalLaunchOperationsPolicyUpdateResult {
  const launchOperationsPolicy = normalizeLocalLaunchOperationsPolicy({
    ...input,
    updatedAt: now
  });

  return {
    snapshot: withEnterpriseSnapshotDefaults({
      ...snapshot,
      launchOperationsPolicy
    }),
    auditLog: [
      createAuditLogEntry(
        "launch.operations_policy.updated",
        "enterprise",
        "launch-operations-policy",
        {
          dueSoonHours: launchOperationsPolicy.dueSoonHours,
          escalateOverdueHours: launchOperationsPolicy.escalateOverdueHours,
          autoReviewEnabled: launchOperationsPolicy.autoReviewEnabled,
          notifyOnDueSoon: launchOperationsPolicy.notifyOnDueSoon,
          notifyOnOverdue: launchOperationsPolicy.notifyOnOverdue
        }
      ),
      ...auditLog
    ]
  };
}
