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
import type { EnterpriseStateFile } from "./enterpriseStateTypes";

export interface CompliancePolicyMutationActor {
  id: string;
  tenantId: string;
  name?: string;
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

export async function runCompliancePolicyRuleUpdateWorkflow<
  Actor extends CompliancePolicyMutationActor
>(input: {
  actor: Actor;
  baseSnapshot?: EnterpriseSnapshot;
  dependencies: CompliancePolicyRuleUpdateWorkflowDependencies<Actor>;
  request: UpdateCompliancePolicyRuleInput;
}): Promise<EnterpriseSnapshot> {
  const currentState = await input.dependencies.loadState();
  const baselineSnapshot = input.baseSnapshot ?? currentState.snapshot;
  const existingRule = baselineSnapshot.compliancePolicies.find(
    (rule) => rule.id === input.request.id
  );

  if (!existingRule) {
    throw new EnterpriseRepositoryError(404, "Compliance policy rule was not found.");
  }

  input.dependencies.assertTenantScoped(input.actor, existingRule.tenantId);
  const organizationUnitIds = normalizedOrganizationUnitIds(input.request);
  const updatedAt = input.dependencies.now?.() ?? new Date().toISOString();
  const rollbackTarget = rollbackTargetOrThrow({
    existingRule,
    request: input.request,
    updatedAt
  });
  assertKnownOrganizationUnits({
    organizationUnitIds: rollbackTarget?.organizationUnitIds ?? organizationUnitIds,
    snapshot: baselineSnapshot
  });

  const state = await input.dependencies.updateState((stateToUpdate) => {
    const liveSnapshot = input.baseSnapshot
      ? {
          ...stateToUpdate.snapshot,
          compliancePolicies: input.baseSnapshot.compliancePolicies,
          organizationUnits: input.baseSnapshot.organizationUnits
        }
      : stateToUpdate.snapshot;
    const liveRule = liveSnapshot.compliancePolicies.find(
      (rule) => rule.id === input.request.id
    );

    if (!liveRule) {
      throw new EnterpriseRepositoryError(404, "Compliance policy rule was not found.");
    }

    input.dependencies.assertTenantScoped(input.actor, liveRule.tenantId);
    const liveRollbackTarget = rollbackTargetOrThrow({
      existingRule: liveRule,
      request: input.request,
      updatedAt
    });
    assertKnownOrganizationUnits({
      organizationUnitIds: liveRollbackTarget?.organizationUnitIds ?? organizationUnitIds,
      snapshot: liveSnapshot
    });
    const updatedRule = applyCompliancePolicyRuleLifecycleUpdate({
      actorName: input.actor.name,
      existingRule: liveRule,
      organizationUnitIds,
      request: input.request,
      rollbackTarget: liveRollbackTarget,
      updatedAt
    });

    return {
      ...stateToUpdate,
      snapshot: {
        ...stateToUpdate.snapshot,
        compliancePolicies: liveSnapshot.compliancePolicies.map((rule) =>
          rule.id === input.request.id ? updatedRule : rule
        )
      },
      auditLog: [
        input.dependencies.createAuditLogEntry(
          input.actor,
          "policy.rule.updated",
          "policy",
          input.request.id,
          compliancePolicyRuleUpdatedAuditMetadata({
            organizationUnitIds,
            request: input.request,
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
