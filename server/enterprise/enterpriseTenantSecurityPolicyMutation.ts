import type {
  AuditAction,
  AuditLogEntry,
  EnterpriseSnapshot,
  TenantSecurityPolicy,
  UpdateTenantSecurityInput
} from "../../src/features/enterprise/types";
import type { EnterpriseStateFile } from "./enterpriseStateTypes";

export interface TenantSecurityPolicyMutationActor {
  name: string;
}

export interface TenantSecurityPolicyUpdateWorkflowDependencies<
  Actor extends TenantSecurityPolicyMutationActor
> {
  createAuditLogEntry: (
    actor: Actor,
    action: AuditAction,
    entityType: AuditLogEntry["entityType"],
    entityId?: string,
    metadata?: AuditLogEntry["metadata"]
  ) => AuditLogEntry;
  now?: () => string;
  updateState: (
    mutator: (state: EnterpriseStateFile) => EnterpriseStateFile
  ) => Promise<EnterpriseStateFile>;
}

export function normalizeAllowedEmailDomains(domains: string[]): string[] {
  return Array.from(
    new Set(
      domains
        .map((domain) => domain.trim().toLowerCase().replace(/^@/, ""))
        .filter(Boolean)
    )
  );
}

function legalHoldChanged(input: {
  request: UpdateTenantSecurityInput;
  snapshot: EnterpriseSnapshot;
}): boolean {
  return (
    input.request.legalHoldEnabled !== input.snapshot.securityPolicy.legalHoldEnabled ||
    input.request.legalHoldReason?.trim() !== input.snapshot.securityPolicy.legalHoldReason
  );
}

export function buildTenantSecurityPolicyUpdate(input: {
  actor: TenantSecurityPolicyMutationActor;
  now: string;
  request: UpdateTenantSecurityInput;
  snapshot: EnterpriseSnapshot;
}): TenantSecurityPolicy {
  const changedLegalHold = legalHoldChanged({
    request: input.request,
    snapshot: input.snapshot
  });

  return {
    allowedEmailDomains: normalizeAllowedEmailDomains(input.request.allowedEmailDomains),
    requireApprovalBeforeSharing: input.request.requireApprovalBeforeSharing,
    allowStudentSelfAccess: input.request.allowStudentSelfAccess,
    defaultTemplateVisibility: input.request.defaultTemplateVisibility,
    dataRetentionDays: input.request.dataRetentionDays,
    legalHoldEnabled: input.request.legalHoldEnabled,
    legalHoldReason: input.request.legalHoldEnabled
      ? input.request.legalHoldReason?.trim() || undefined
      : undefined,
    legalHoldUpdatedAt: changedLegalHold
      ? input.now
      : input.snapshot.securityPolicy.legalHoldUpdatedAt,
    legalHoldUpdatedByName: changedLegalHold
      ? input.actor.name
      : input.snapshot.securityPolicy.legalHoldUpdatedByName,
    updatedAt: input.now
  };
}

export function tenantSecurityPolicyUpdatedAuditMetadata(
  policy: TenantSecurityPolicy
): Record<string, boolean | null | number | string> {
  return {
    domainCount: policy.allowedEmailDomains.length,
    allowedEmailDomains: policy.allowedEmailDomains.join(","),
    requireApprovalBeforeSharing: policy.requireApprovalBeforeSharing,
    allowStudentSelfAccess: policy.allowStudentSelfAccess,
    defaultTemplateVisibility: policy.defaultTemplateVisibility,
    dataRetentionDays: policy.dataRetentionDays,
    legalHoldEnabled: policy.legalHoldEnabled,
    legalHoldReason: policy.legalHoldReason ?? null
  };
}

export async function runTenantSecurityPolicyUpdateWorkflow<
  Actor extends TenantSecurityPolicyMutationActor
>(input: {
  actor: Actor;
  baseSnapshot?: EnterpriseSnapshot;
  dependencies: TenantSecurityPolicyUpdateWorkflowDependencies<Actor>;
  request: UpdateTenantSecurityInput;
}): Promise<EnterpriseSnapshot> {
  const state = await input.dependencies.updateState((stateToUpdate) => {
    const liveSnapshot = input.baseSnapshot
      ? {
          ...stateToUpdate.snapshot,
          securityPolicy: input.baseSnapshot.securityPolicy
        }
      : stateToUpdate.snapshot;
    const now = input.dependencies.now?.() ?? new Date().toISOString();
    const nextPolicy = buildTenantSecurityPolicyUpdate({
      actor: input.actor,
      now,
      request: input.request,
      snapshot: liveSnapshot
    });

    return {
      ...stateToUpdate,
      snapshot: {
        ...liveSnapshot,
        securityPolicy: nextPolicy
      },
      auditLog: [
        input.dependencies.createAuditLogEntry(
          input.actor,
          "tenant.security.updated",
          "enterprise",
          "security-policy",
          tenantSecurityPolicyUpdatedAuditMetadata(nextPolicy)
        ),
        ...stateToUpdate.auditLog
      ]
    };
  });

  return state.snapshot;
}
