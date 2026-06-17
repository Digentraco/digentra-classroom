import { randomUUID } from "crypto";
import type {
  AuditAction,
  AuditLogEntry,
  EnterpriseRole
} from "../../src/features/enterprise/types";
import { EnterpriseRepositoryError } from "./enterpriseErrors";

export interface EnterpriseAuditActor {
  id: string;
  tenantId: string;
  name: string;
  email?: string;
  roles: EnterpriseRole[];
  organizationUnitId?: string;
  roleOverride?: EnterpriseRole;
  sessionId?: string;
  requestId?: string;
  ipAddress?: string;
  userAgent?: string;
}

export function createEnterpriseAuditLogEntry(
  actor: EnterpriseAuditActor,
  action: AuditAction,
  entityType: AuditLogEntry["entityType"],
  entityId?: string,
  metadata?: AuditLogEntry["metadata"]
): AuditLogEntry {
  const auditMetadata = actor.roleOverride
    ? {
        ...(metadata ?? {}),
        actorRoleOverride: actor.roleOverride
      }
    : metadata;

  return {
    id: `audit_${Date.now()}_${randomUUID().slice(0, 8)}`,
    tenantId: actor.tenantId,
    requestId: actor.requestId,
    actorId: actor.id,
    actorName: actor.name,
    actorRoles: actor.roles,
    action,
    entityType,
    entityId,
    createdAt: new Date().toISOString(),
    ipAddress: actor.ipAddress,
    userAgent: actor.userAgent,
    metadata: auditMetadata
  };
}

export function assertEnterpriseTenantScoped(
  actor: Pick<EnterpriseAuditActor, "tenantId">,
  entityTenantId?: string,
  message = "Requested record does not belong to the active tenant."
): void {
  if (entityTenantId && entityTenantId !== actor.tenantId) {
    throw new EnterpriseRepositoryError(403, message);
  }
}
