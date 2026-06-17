import { recomputeApprovalQueue } from "./enterpriseLocalLaunchReadiness";
import type {
  AuditLogEntry,
  EnterpriseSnapshot
} from "./types";

export interface RunLocalTenantHealthReviewInput {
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

export interface RunLocalTenantHealthReviewResult {
  snapshot: EnterpriseSnapshot;
  auditLog: AuditLogEntry[];
}

export function runLocalTenantHealthReview({
  snapshot,
  auditLog,
  now = new Date().toISOString(),
  createAuditLogEntry
}: RunLocalTenantHealthReviewInput): RunLocalTenantHealthReviewResult {
  const nextSnapshot = recomputeApprovalQueue({
    ...snapshot,
    tenantHealth: {
      ...snapshot.tenantHealth,
      reviewedAt: now,
      reviewedByName: snapshot.user.name
    }
  });

  return {
    snapshot: nextSnapshot,
    auditLog: [
      createAuditLogEntry("tenant.health.reviewed", "tenant_health", snapshot.tenant.id, {
        score: nextSnapshot.tenantHealth.score,
        status: nextSnapshot.tenantHealth.status,
        daysToRenewal: nextSnapshot.tenantHealth.daysToRenewal
      }),
      ...auditLog
    ]
  };
}
