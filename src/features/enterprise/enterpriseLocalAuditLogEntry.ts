import { localEnterpriseState } from "./enterpriseApiLocalState";
import type { AuditLogEntry } from "./types";

export function createLocalAuditLogEntry(
  action: AuditLogEntry["action"],
  entityType: AuditLogEntry["entityType"],
  entityId?: string,
  metadata?: AuditLogEntry["metadata"]
): AuditLogEntry {
  return {
    id: `local_audit_${Date.now()}`,
    tenantId: localEnterpriseState.snapshot.tenant.id,
    requestId: `local_${Date.now()}`,
    actorId: localEnterpriseState.snapshot.user.id,
    actorName: localEnterpriseState.snapshot.user.name,
    actorRoles: localEnterpriseState.snapshot.user.roles,
    action,
    entityType,
    entityId,
    createdAt: new Date().toISOString(),
    metadata
  };
}
