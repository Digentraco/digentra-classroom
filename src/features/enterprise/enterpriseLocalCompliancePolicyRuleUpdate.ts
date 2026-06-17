import { EnterpriseApiError } from "./enterpriseApiErrors";
import {
  AuditLogEntry,
  CompliancePolicyRule,
  CompliancePolicyRuleVersion,
  EnterpriseSnapshot,
  UpdateCompliancePolicyRuleInput
} from "./types";
import {
  applyCompliancePolicyRuleLifecycleUpdate,
  findCompliancePolicyRollbackVersion
} from "./enterpriseCompliancePolicyLifecycle";

export interface RunLocalCompliancePolicyRuleUpdateInput {
  input: UpdateCompliancePolicyRuleInput;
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

export interface RunLocalCompliancePolicyRuleUpdateResult {
  snapshot: EnterpriseSnapshot;
  auditLog: AuditLogEntry[];
  rule: CompliancePolicyRule;
}

export function normalizePolicyOrganizationUnitIds(ids?: string[]) {
  return ids?.length ? Array.from(new Set(ids.filter(Boolean))) : undefined;
}

function rollbackTargetOrThrow(input: {
  existing: CompliancePolicyRule;
  request: UpdateCompliancePolicyRuleInput;
  updatedAt: string;
}): CompliancePolicyRuleVersion | undefined {
  if (!input.request.rollbackVersion) {
    return undefined;
  }

  const target = findCompliancePolicyRollbackVersion({
    rule: input.existing,
    rollbackVersion: input.request.rollbackVersion,
    updatedAt: input.updatedAt
  });

  if (!target) {
    throw new EnterpriseApiError("Rollback target policy version was not found.");
  }

  return target;
}

export function runLocalCompliancePolicyRuleUpdate({
  input,
  snapshot,
  auditLog,
  now = new Date().toISOString(),
  createAuditLogEntry
}: RunLocalCompliancePolicyRuleUpdateInput): RunLocalCompliancePolicyRuleUpdateResult {
  const existing = snapshot.compliancePolicies.find((rule) => rule.id === input.id);

  if (!existing) {
    throw new EnterpriseApiError("Compliance policy rule was not found.");
  }

  const organizationUnitIds = normalizePolicyOrganizationUnitIds(input.organizationUnitIds);
  const rollbackTarget = rollbackTargetOrThrow({
    existing,
    request: input,
    updatedAt: now
  });
  const rule = applyCompliancePolicyRuleLifecycleUpdate({
    actorName: snapshot.user.name,
    existingRule: existing,
    organizationUnitIds,
    request: input,
    rollbackTarget,
    updatedAt: now
  });
  const nextSnapshot = {
    ...snapshot,
    compliancePolicies: snapshot.compliancePolicies.map((item) =>
      item.id === input.id ? rule : item
    )
  };

  return {
    snapshot: nextSnapshot,
    auditLog: [
      createAuditLogEntry("policy.rule.updated", "policy", input.id, {
        status: rule.status,
        effect: rule.effect,
        severity: rule.severity,
        organizationUnitIds: rule.organizationUnitIds?.join(",") || null,
        version: String(rule.version ?? ""),
        previousVersion: String(rule.previousVersion ?? ""),
        approvalStatus: rule.approvalStatus ?? null,
        effectiveAt: rule.effectiveAt ?? null,
        approvedByName: rule.approvedByName ?? null,
        changeSummary: rule.changeSummary ?? null,
        rollbackVersion: input.rollbackVersion ? String(input.rollbackVersion) : null,
        rollbackTargetStatus: rollbackTarget?.status ?? null,
        requestedOrganizationUnitIds: organizationUnitIds?.join(",") || null
      }),
      ...auditLog
    ],
    rule
  };
}
