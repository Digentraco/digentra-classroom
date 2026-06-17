import { EnterpriseApiError } from "./enterpriseApiErrors";
import {
  AuditLogEntry,
  CompliancePolicyRule,
  EnterpriseSnapshot,
  UpdateCompliancePolicyRuleInput
} from "./types";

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
  const rule: CompliancePolicyRule = {
    ...existing,
    status: input.status,
    effect: input.effect,
    severity: input.severity,
    organizationUnitIds,
    updatedAt: now
  };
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
        status: input.status,
        effect: input.effect,
        severity: input.severity,
        organizationUnitIds: organizationUnitIds?.join(",") || null
      }),
      ...auditLog
    ],
    rule
  };
}
