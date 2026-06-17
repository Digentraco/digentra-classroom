import type {
  CompliancePolicyRule,
  RolePermissionMatrixItem
} from "../../src/features/enterprise/types";
import { normalizeCompliancePolicyRuleLifecycle } from "../../src/features/enterprise/enterpriseCompliancePolicyLifecycle";

export interface NormalizeRoleMatrixInput {
  matrix?: RolePermissionMatrixItem[];
  seedRolePermissions: RolePermissionMatrixItem[];
}

export interface NormalizeCompliancePoliciesInput {
  fallbackPolicies: CompliancePolicyRule[];
  now?: Date;
  policies?: CompliancePolicyRule[];
  tenantId: string;
}

export function normalizeRoleMatrix(
  input: NormalizeRoleMatrixInput
): RolePermissionMatrixItem[] {
  const currentByRole = new Map((input.matrix ?? []).map((item) => [item.role, item]));

  return input.seedRolePermissions.map((defaultItem) => {
    const currentItem = currentByRole.get(defaultItem.role);
    const permissions = currentItem?.permissions?.length
      ? Array.from(new Set([...defaultItem.permissions, ...currentItem.permissions]))
      : defaultItem.permissions;

    return {
      ...defaultItem,
      ...currentItem,
      label: currentItem?.label || defaultItem.label,
      description: currentItem?.description || defaultItem.description,
      permissions,
      locked: defaultItem.locked || currentItem?.locked
    };
  });
}

export function normalizeCompliancePolicies(
  input: NormalizeCompliancePoliciesInput
): CompliancePolicyRule[] {
  const now = input.now ?? new Date();
  const policyById = new Map(input.fallbackPolicies.map((policy) => [policy.id, policy]));

  (input.policies ?? []).forEach((policy) => {
    policyById.set(policy.id, {
      ...(policyById.get(policy.id) ?? policy),
      ...policy,
      organizationUnitIds: policy.organizationUnitIds?.filter(Boolean)
    });
  });

  return Array.from(policyById.values()).map((policy) =>
    normalizeCompliancePolicyRuleLifecycle({
      now: now.toISOString(),
      rule: {
        ...policy,
        tenantId: policy.tenantId ?? input.tenantId,
        status: policy.status ?? "enabled",
        effect: policy.effect ?? "allow",
        severity: policy.severity ?? "info",
        organizationUnitIds: policy.organizationUnitIds?.length
          ? Array.from(new Set(policy.organizationUnitIds))
          : undefined,
        updatedAt: policy.updatedAt ?? now.toISOString()
      }
    })
  );
}
