import {
  AuditLogEntry,
  EnterpriseSnapshot,
  TenantSecurityPolicy,
  UpdateTenantSecurityInput
} from "./types";

export interface RunLocalTenantSecurityPolicyUpdateInput {
  input: UpdateTenantSecurityInput;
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

export interface RunLocalTenantSecurityPolicyUpdateResult {
  snapshot: EnterpriseSnapshot;
  auditLog: AuditLogEntry[];
  securityPolicy: TenantSecurityPolicy;
}

export function normalizeAllowedEmailDomains(domains: string[]) {
  return Array.from(
    new Set(
      domains
        .map((domain) => domain.trim().toLowerCase().replace(/^@/, ""))
        .filter(Boolean)
    )
  );
}

export function runLocalTenantSecurityPolicyUpdate({
  input,
  snapshot,
  auditLog,
  now = new Date().toISOString(),
  createAuditLogEntry
}: RunLocalTenantSecurityPolicyUpdateInput): RunLocalTenantSecurityPolicyUpdateResult {
  const allowedEmailDomains = normalizeAllowedEmailDomains(input.allowedEmailDomains);
  const legalHoldReason = input.legalHoldEnabled ? input.legalHoldReason?.trim() || undefined : undefined;
  const legalHoldChanged =
    input.legalHoldEnabled !== snapshot.securityPolicy.legalHoldEnabled ||
    legalHoldReason !== snapshot.securityPolicy.legalHoldReason;
  const securityPolicy: TenantSecurityPolicy = {
    allowedEmailDomains,
    requireApprovalBeforeSharing: input.requireApprovalBeforeSharing,
    allowStudentSelfAccess: input.allowStudentSelfAccess,
    defaultTemplateVisibility: input.defaultTemplateVisibility,
    dataRetentionDays: input.dataRetentionDays,
    legalHoldEnabled: input.legalHoldEnabled,
    legalHoldReason,
    legalHoldUpdatedAt: legalHoldChanged ? now : snapshot.securityPolicy.legalHoldUpdatedAt,
    legalHoldUpdatedByName: legalHoldChanged
      ? snapshot.user.name
      : snapshot.securityPolicy.legalHoldUpdatedByName,
    updatedAt: now
  };
  const nextSnapshot = {
    ...snapshot,
    securityPolicy
  };

  return {
    snapshot: nextSnapshot,
    auditLog: [
      createAuditLogEntry("tenant.security.updated", "enterprise", "security-policy", {
        domainCount: allowedEmailDomains.length,
        allowedEmailDomains: allowedEmailDomains.join(","),
        requireApprovalBeforeSharing: input.requireApprovalBeforeSharing,
        allowStudentSelfAccess: input.allowStudentSelfAccess,
        defaultTemplateVisibility: input.defaultTemplateVisibility,
        dataRetentionDays: input.dataRetentionDays,
        legalHoldEnabled: input.legalHoldEnabled,
        legalHoldReason: input.legalHoldReason?.trim() || null
      }),
      ...auditLog
    ],
    securityPolicy
  };
}
