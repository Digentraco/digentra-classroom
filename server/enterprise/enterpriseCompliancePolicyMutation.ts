import type {
  AuditAction,
  AuditLogEntry,
  CompliancePolicyRule,
  EnterpriseSnapshot,
  UpdateCompliancePolicyRuleInput
} from "../../src/features/enterprise/types";
import { EnterpriseRepositoryError } from "./enterpriseErrors";
import type { EnterpriseStateFile } from "./enterpriseStateTypes";

export interface CompliancePolicyMutationActor {
  id: string;
  tenantId: string;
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

function applyCompliancePolicyRuleUpdate(input: {
  existingRule: CompliancePolicyRule;
  organizationUnitIds?: string[];
  request: UpdateCompliancePolicyRuleInput;
  updatedAt: string;
}): CompliancePolicyRule {
  return {
    ...input.existingRule,
    status: input.request.status,
    effect: input.request.effect,
    severity: input.request.severity,
    organizationUnitIds: input.organizationUnitIds,
    updatedAt: input.updatedAt
  };
}

function compliancePolicyRuleUpdatedAuditMetadata(input: {
  organizationUnitIds?: string[];
  request: UpdateCompliancePolicyRuleInput;
}): Record<string, null | string> {
  return {
    status: input.request.status,
    effect: input.request.effect,
    severity: input.request.severity,
    organizationUnitIds: input.organizationUnitIds?.join(",") || null
  };
}

export async function runCompliancePolicyRuleUpdateWorkflow<
  Actor extends CompliancePolicyMutationActor
>(input: {
  actor: Actor;
  dependencies: CompliancePolicyRuleUpdateWorkflowDependencies<Actor>;
  request: UpdateCompliancePolicyRuleInput;
}): Promise<EnterpriseSnapshot> {
  const currentState = await input.dependencies.loadState();
  const existingRule = currentState.snapshot.compliancePolicies.find(
    (rule) => rule.id === input.request.id
  );

  if (!existingRule) {
    throw new EnterpriseRepositoryError(404, "Compliance policy rule was not found.");
  }

  input.dependencies.assertTenantScoped(input.actor, existingRule.tenantId);
  const organizationUnitIds = normalizedOrganizationUnitIds(input.request);
  assertKnownOrganizationUnits({
    organizationUnitIds,
    snapshot: currentState.snapshot
  });

  const updatedAt = input.dependencies.now?.() ?? new Date().toISOString();
  const state = await input.dependencies.updateState((stateToUpdate) => {
    const liveRule = stateToUpdate.snapshot.compliancePolicies.find(
      (rule) => rule.id === input.request.id
    );

    if (!liveRule) {
      throw new EnterpriseRepositoryError(404, "Compliance policy rule was not found.");
    }

    input.dependencies.assertTenantScoped(input.actor, liveRule.tenantId);
    assertKnownOrganizationUnits({
      organizationUnitIds,
      snapshot: stateToUpdate.snapshot
    });

    return {
      ...stateToUpdate,
      snapshot: {
        ...stateToUpdate.snapshot,
        compliancePolicies: stateToUpdate.snapshot.compliancePolicies.map((rule) =>
          rule.id === input.request.id
            ? applyCompliancePolicyRuleUpdate({
                existingRule: rule,
                organizationUnitIds,
                request: input.request,
                updatedAt
              })
            : rule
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
            request: input.request
          })
        ),
        ...stateToUpdate.auditLog
      ]
    };
  });

  return state.snapshot;
}
