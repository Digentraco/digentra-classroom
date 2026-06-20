import type {
  AuditAction,
  AuditLogEntry,
  EnterpriseSnapshot,
  TenantSecurityPolicy,
  UpdateTenantSecurityInput
} from "../../src/features/enterprise/types";
import { EnterpriseRepositoryError } from "./enterpriseErrors";
import {
  isEnterpriseProductionRuntime,
  shouldUsePostgresEnterpriseState
} from "./enterpriseRuntimeBackend";
import type { EnterpriseStateFile } from "./enterpriseStateTypes";
import { validateTenantAdminActor } from "./enterpriseTenantAdminValidation";
import { validateUpdateTenantSecurityInput } from "./enterpriseTenantSettingsValidation";

export interface TenantSecurityPolicyMutationActor {
  name: string;
}

export interface TenantSecurityPolicyWorkflowActor
  extends TenantSecurityPolicyMutationActor {
  id: string;
  tenantId: string;
}

export interface TenantSecurityPolicyUpdateWorkflowDependencies<
  Actor extends TenantSecurityPolicyWorkflowActor
> {
  assertTenantScoped: (actor: Actor, tenantId?: string) => void;
  createAuditLogEntry: (
    actor: Actor,
    action: AuditAction,
    entityType: AuditLogEntry["entityType"],
    entityId?: string,
    metadata?: AuditLogEntry["metadata"]
  ) => AuditLogEntry;
  loadState: () => Promise<EnterpriseStateFile>;
  now?: () => string;
  persistTenantSecurityPolicyUpdateToPostgres?: (input: {
    auditLog: AuditLogEntry[];
    snapshot: EnterpriseSnapshot;
  }) => Promise<EnterpriseSnapshot>;
  updateState: (
    mutator: (state: EnterpriseStateFile) => EnterpriseStateFile
  ) => Promise<EnterpriseStateFile>;
}

function shouldUsePostgresAuthoritativeTenantSecurityPolicyPersistence(): boolean {
  return isEnterpriseProductionRuntime() && shouldUsePostgresEnterpriseState();
}

function assertTenantSecurityPolicyPersistenceAuthority(input: {
  baseSnapshot?: EnterpriseSnapshot;
  persistTenantSecurityPolicyUpdateToPostgres?: (input: {
    auditLog: AuditLogEntry[];
    snapshot: EnterpriseSnapshot;
  }) => Promise<EnterpriseSnapshot>;
}): boolean {
  if (!shouldUsePostgresAuthoritativeTenantSecurityPolicyPersistence()) {
    return false;
  }

  if (!input.baseSnapshot) {
    throw new EnterpriseRepositoryError(
      503,
      "PostgreSQL-authoritative tenant security policy update requires a PostgreSQL-backed base snapshot."
    );
  }

  if (!input.persistTenantSecurityPolicyUpdateToPostgres) {
    throw new EnterpriseRepositoryError(
      503,
      "PostgreSQL-authoritative tenant security policy persistence is required before updating security policy in production."
    );
  }

  return true;
}

function validateTenantSecurityPolicyWorkflowActor<
  Actor extends TenantSecurityPolicyWorkflowActor
>(actor: Actor): Actor {
  const validatedActor = validateTenantAdminActor(
    actor,
    "Enterprise tenant security policy actor is invalid"
  );

  return {
    ...actor,
    id: validatedActor.id,
    name: validatedActor.name,
    tenantId: validatedActor.tenantId
  };
}

function assertTenantSecurityPolicySnapshotTenantScoped(input: {
  actor: TenantSecurityPolicyWorkflowActor;
  label: string;
  snapshot: EnterpriseSnapshot;
}): void {
  if (input.snapshot.tenant.id !== input.actor.tenantId) {
    throw new EnterpriseRepositoryError(
      403,
      `${input.label} is not scoped to the acting tenant.`
    );
  }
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
  Actor extends TenantSecurityPolicyWorkflowActor
>(input: {
  actor: Actor;
  baseSnapshot?: EnterpriseSnapshot;
  dependencies: TenantSecurityPolicyUpdateWorkflowDependencies<Actor>;
  request: UpdateTenantSecurityInput;
}): Promise<EnterpriseSnapshot> {
  const request = validateUpdateTenantSecurityInput(input.request);
  const actor = validateTenantSecurityPolicyWorkflowActor(input.actor);
  if (input.baseSnapshot) {
    assertTenantSecurityPolicySnapshotTenantScoped({
      actor,
      label: "Tenant security policy base snapshot",
      snapshot: input.baseSnapshot
    });
    input.dependencies.assertTenantScoped(actor, input.baseSnapshot.tenant.id);
  }
  const usePostgresAuthoritativePersistence =
    assertTenantSecurityPolicyPersistenceAuthority({
      baseSnapshot: input.baseSnapshot,
      persistTenantSecurityPolicyUpdateToPostgres:
        input.dependencies.persistTenantSecurityPolicyUpdateToPostgres
    });
  const currentState = usePostgresAuthoritativePersistence || input.baseSnapshot
    ? undefined
    : await input.dependencies.loadState();
  const baselineSnapshot = input.baseSnapshot ?? currentState!.snapshot;
  assertTenantSecurityPolicySnapshotTenantScoped({
    actor,
    label: "Tenant security policy baseline snapshot",
    snapshot: baselineSnapshot
  });
  input.dependencies.assertTenantScoped(actor, baselineSnapshot.tenant.id);

  if (usePostgresAuthoritativePersistence) {
    const now = input.dependencies.now?.() ?? new Date().toISOString();
    const nextPolicy = buildTenantSecurityPolicyUpdate({
      actor,
      now,
      request,
      snapshot: baselineSnapshot
    });
    const snapshot = {
      ...baselineSnapshot,
      securityPolicy: nextPolicy
    };
    assertTenantSecurityPolicySnapshotTenantScoped({
      actor,
      label: "Tenant security policy persistence snapshot",
      snapshot
    });
    input.dependencies.assertTenantScoped(actor, snapshot.tenant.id);

    const persistedSnapshot =
      await input.dependencies.persistTenantSecurityPolicyUpdateToPostgres!({
        auditLog: [
          input.dependencies.createAuditLogEntry(
            actor,
            "tenant.security.updated",
            "enterprise",
            "security-policy",
            tenantSecurityPolicyUpdatedAuditMetadata(nextPolicy)
          )
        ],
        snapshot
      });
    assertTenantSecurityPolicySnapshotTenantScoped({
      actor,
      label: "Persisted tenant security policy snapshot",
      snapshot: persistedSnapshot
    });
    input.dependencies.assertTenantScoped(actor, persistedSnapshot.tenant.id);

    return persistedSnapshot;
  }

  const state = await input.dependencies.updateState((stateToUpdate) => {
    const liveSnapshot = input.baseSnapshot
      ? {
          ...stateToUpdate.snapshot,
          tenant: input.baseSnapshot.tenant,
          securityPolicy: input.baseSnapshot.securityPolicy
        }
      : stateToUpdate.snapshot;
    assertTenantSecurityPolicySnapshotTenantScoped({
      actor,
      label: "Tenant security policy live snapshot",
      snapshot: liveSnapshot
    });
    input.dependencies.assertTenantScoped(actor, liveSnapshot.tenant.id);

    const now = input.dependencies.now?.() ?? new Date().toISOString();
    const nextPolicy = buildTenantSecurityPolicyUpdate({
      actor,
      now,
      request,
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
          actor,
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
