import type {
  AuditAction,
  AuditLogEntry,
  CompliancePolicyRule,
  CompliancePolicyRuleVersion,
  EnterpriseSnapshot,
  UpdateCompliancePolicyRuleInput
} from "../../src/features/enterprise/types";
import {
  applyCompliancePolicyRuleLifecycleUpdate,
  findCompliancePolicyRollbackVersion
} from "../../src/features/enterprise/enterpriseCompliancePolicyLifecycle";
import { EnterpriseRepositoryError } from "./enterpriseErrors";
import { validateUpdateCompliancePolicyRuleInput } from "./enterprisePolicyValidation";
import {
  isEnterpriseProductionRuntime,
  shouldUsePostgresEnterpriseState
} from "./enterpriseRuntimeBackend";
import type { EnterpriseStateFile } from "./enterpriseStateTypes";
import { validateTenantAdminActor } from "./enterpriseTenantAdminValidation";

export interface CompliancePolicyMutationActor {
  id: string;
  tenantId: string;
  name: string;
}

export interface CompliancePolicyRuleUpdateWorkflowDependencies<
  Actor extends CompliancePolicyMutationActor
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
  persistCompliancePolicyRuleUpdateToPostgres?: (input: {
    auditLog: AuditLogEntry[];
    snapshot: EnterpriseSnapshot;
  }) => Promise<EnterpriseSnapshot>;
  updateState: (
    mutator: (state: EnterpriseStateFile) => EnterpriseStateFile
  ) => Promise<EnterpriseStateFile>;
}

function normalizedOrganizationUnitIds(
  input: UpdateCompliancePolicyRuleInput
): string[] | undefined {
  return input.organizationUnitIds?.length
    ? Array.from(new Set(input.organizationUnitIds.filter(Boolean)))
    : undefined;
}

function assertKnownOrganizationUnits(input: {
  organizationUnitIds?: string[];
  snapshot: EnterpriseSnapshot;
}): void {
  const missingUnitIds =
    input.organizationUnitIds?.filter(
      (unitId) => !input.snapshot.organizationUnits.some((unit) => unit.id === unitId)
    ) ?? [];

  if (missingUnitIds.length) {
    throw new EnterpriseRepositoryError(404, "One or more organization units were not found.");
  }
}

function rollbackTargetOrThrow(input: {
  existingRule: CompliancePolicyRule;
  request: UpdateCompliancePolicyRuleInput;
  updatedAt: string;
}): CompliancePolicyRuleVersion | undefined {
  if (!input.request.rollbackVersion) {
    return undefined;
  }

  const target = findCompliancePolicyRollbackVersion({
    rule: input.existingRule,
    rollbackVersion: input.request.rollbackVersion,
    updatedAt: input.updatedAt
  });

  if (!target) {
    throw new EnterpriseRepositoryError(409, "Rollback target policy version was not found.");
  }

  return target;
}

function compliancePolicyRuleUpdatedAuditMetadata(input: {
  organizationUnitIds?: string[];
  request: UpdateCompliancePolicyRuleInput;
  rollbackTarget?: CompliancePolicyRuleVersion;
  updatedRule: CompliancePolicyRule;
}): Record<string, null | string> {
  return {
    status: input.updatedRule.status,
    effect: input.updatedRule.effect,
    severity: input.updatedRule.severity,
    organizationUnitIds: input.updatedRule.organizationUnitIds?.join(",") || null,
    version: String(input.updatedRule.version ?? ""),
    previousVersion: String(input.updatedRule.previousVersion ?? ""),
    approvalStatus: input.updatedRule.approvalStatus ?? null,
    effectiveAt: input.updatedRule.effectiveAt ?? null,
    approvedByName: input.updatedRule.approvedByName ?? null,
    changeSummary: input.updatedRule.changeSummary ?? null,
    rollbackVersion: input.request.rollbackVersion ? String(input.request.rollbackVersion) : null,
    rollbackTargetStatus: input.rollbackTarget?.status ?? null,
    requestedOrganizationUnitIds: input.organizationUnitIds?.join(",") || null
  };
}

function shouldUsePostgresAuthoritativeCompliancePolicyRuleUpdate(): boolean {
  return isEnterpriseProductionRuntime() && shouldUsePostgresEnterpriseState();
}

function assertCompliancePolicyRuleUpdateAuthority(input: {
  baseSnapshot?: EnterpriseSnapshot;
  persistCompliancePolicyRuleUpdateToPostgres?: (input: {
    auditLog: AuditLogEntry[];
    snapshot: EnterpriseSnapshot;
  }) => Promise<EnterpriseSnapshot>;
}): boolean {
  if (!shouldUsePostgresAuthoritativeCompliancePolicyRuleUpdate()) {
    return false;
  }

  if (!input.baseSnapshot || !input.persistCompliancePolicyRuleUpdateToPostgres) {
    throw new EnterpriseRepositoryError(
      503,
      "PostgreSQL-authoritative compliance policy rule update requires a PostgreSQL-backed base snapshot and persistence dependency."
    );
  }

  return true;
}

function validateCompliancePolicyRuleUpdateActor<
  Actor extends CompliancePolicyMutationActor
>(actor: Actor): Actor {
  const validatedActor = validateTenantAdminActor(
    actor,
    "Enterprise compliance policy rule actor is invalid"
  );

  return {
    ...actor,
    id: validatedActor.id,
    name: validatedActor.name,
    tenantId: validatedActor.tenantId
  };
}

function assertCompliancePolicyRuleSnapshotTenantScoped(input: {
  actor: CompliancePolicyMutationActor;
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

export async function runCompliancePolicyRuleUpdateWorkflow<
  Actor extends CompliancePolicyMutationActor
>(input: {
  actor: Actor;
  baseSnapshot?: EnterpriseSnapshot;
  dependencies: CompliancePolicyRuleUpdateWorkflowDependencies<Actor>;
  request: UpdateCompliancePolicyRuleInput;
}): Promise<EnterpriseSnapshot> {
  const request = validateUpdateCompliancePolicyRuleInput(input.request);
  const actor = validateCompliancePolicyRuleUpdateActor(input.actor);
  if (input.baseSnapshot) {
    assertCompliancePolicyRuleSnapshotTenantScoped({
      actor,
      label: "Compliance policy rule base snapshot",
      snapshot: input.baseSnapshot
    });
    input.dependencies.assertTenantScoped(actor, input.baseSnapshot.tenant.id);
  }
  const usePostgresAuthoritativePersistence = assertCompliancePolicyRuleUpdateAuthority({
    baseSnapshot: input.baseSnapshot,
    persistCompliancePolicyRuleUpdateToPostgres:
      input.dependencies.persistCompliancePolicyRuleUpdateToPostgres
  });
  const currentState = usePostgresAuthoritativePersistence
    ? undefined
    : await input.dependencies.loadState();
  const baselineSnapshot = input.baseSnapshot ?? currentState!.snapshot;
  assertCompliancePolicyRuleSnapshotTenantScoped({
    actor,
    label: "Compliance policy rule baseline snapshot",
    snapshot: baselineSnapshot
  });
  input.dependencies.assertTenantScoped(actor, baselineSnapshot.tenant.id);
  const existingRule = baselineSnapshot.compliancePolicies.find(
    (rule) => rule.id === request.id
  );

  if (!existingRule) {
    throw new EnterpriseRepositoryError(404, "Compliance policy rule was not found.");
  }

  input.dependencies.assertTenantScoped(actor, existingRule.tenantId);
  const organizationUnitIds = normalizedOrganizationUnitIds(request);
  const updatedAt = input.dependencies.now?.() ?? new Date().toISOString();
  const rollbackTarget = rollbackTargetOrThrow({
    existingRule,
    request,
    updatedAt
  });
  assertKnownOrganizationUnits({
    organizationUnitIds: rollbackTarget?.organizationUnitIds ?? organizationUnitIds,
    snapshot: baselineSnapshot
  });

  if (usePostgresAuthoritativePersistence) {
    const updatedRule = applyCompliancePolicyRuleLifecycleUpdate({
      actorName: actor.name,
      existingRule,
      organizationUnitIds,
      request,
      rollbackTarget,
      updatedAt
    });
    const nextSnapshot = {
      ...baselineSnapshot,
      compliancePolicies: baselineSnapshot.compliancePolicies.map((rule) =>
        rule.id === request.id ? updatedRule : rule
      )
    };
    assertCompliancePolicyRuleSnapshotTenantScoped({
      actor,
      label: "Compliance policy rule persistence snapshot",
      snapshot: nextSnapshot
    });
    input.dependencies.assertTenantScoped(actor, nextSnapshot.tenant.id);
    const auditLog = [
      input.dependencies.createAuditLogEntry(
        actor,
        "policy.rule.updated",
        "policy",
        request.id,
        compliancePolicyRuleUpdatedAuditMetadata({
          organizationUnitIds,
          request,
          rollbackTarget,
          updatedRule
        })
      )
    ];
    const persistedSnapshot =
      await input.dependencies.persistCompliancePolicyRuleUpdateToPostgres!({
        auditLog,
        snapshot: nextSnapshot
      });
    assertCompliancePolicyRuleSnapshotTenantScoped({
      actor,
      label: "Persisted compliance policy rule snapshot",
      snapshot: persistedSnapshot
    });
    input.dependencies.assertTenantScoped(actor, persistedSnapshot.tenant.id);
    return persistedSnapshot;
  }

  const state = await input.dependencies.updateState((stateToUpdate) => {
    const liveSnapshot = input.baseSnapshot
      ? {
          ...stateToUpdate.snapshot,
          compliancePolicies: input.baseSnapshot.compliancePolicies,
          organizationUnits: input.baseSnapshot.organizationUnits
        }
      : stateToUpdate.snapshot;
    assertCompliancePolicyRuleSnapshotTenantScoped({
      actor,
      label: "Compliance policy rule live snapshot",
      snapshot: liveSnapshot
    });
    input.dependencies.assertTenantScoped(actor, liveSnapshot.tenant.id);
    const liveRule = liveSnapshot.compliancePolicies.find(
      (rule) => rule.id === request.id
    );

    if (!liveRule) {
      throw new EnterpriseRepositoryError(404, "Compliance policy rule was not found.");
    }

    input.dependencies.assertTenantScoped(actor, liveRule.tenantId);
    const liveRollbackTarget = rollbackTargetOrThrow({
      existingRule: liveRule,
      request,
      updatedAt
    });
    assertKnownOrganizationUnits({
      organizationUnitIds: liveRollbackTarget?.organizationUnitIds ?? organizationUnitIds,
      snapshot: liveSnapshot
    });
    const updatedRule = applyCompliancePolicyRuleLifecycleUpdate({
      actorName: actor.name,
      existingRule: liveRule,
      organizationUnitIds,
      request,
      rollbackTarget: liveRollbackTarget,
      updatedAt
    });

    return {
      ...stateToUpdate,
      snapshot: {
        ...stateToUpdate.snapshot,
        compliancePolicies: liveSnapshot.compliancePolicies.map((rule) =>
          rule.id === request.id ? updatedRule : rule
        )
      },
      auditLog: [
        input.dependencies.createAuditLogEntry(
          actor,
          "policy.rule.updated",
          "policy",
          request.id,
          compliancePolicyRuleUpdatedAuditMetadata({
            organizationUnitIds,
            request,
            rollbackTarget: liveRollbackTarget,
            updatedRule
          })
        ),
        ...stateToUpdate.auditLog
      ]
    };
  });

  return state.snapshot;
}
