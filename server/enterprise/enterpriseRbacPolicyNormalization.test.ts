import { describe, expect, it } from "vitest";
import type {
  CompliancePolicyRule,
  RolePermissionMatrixItem
} from "../../src/features/enterprise/types";
import {
  normalizeCompliancePolicies,
  normalizeRoleMatrix
} from "./enterpriseRbacPolicyNormalization";

const now = new Date("2026-06-15T13:15:00.000Z");

function roleMatrixItem(
  overrides: Partial<RolePermissionMatrixItem> & Pick<RolePermissionMatrixItem, "role">
): RolePermissionMatrixItem {
  return {
    description: `${overrides.role} description`,
    label: overrides.role,
    permissions: ["resource.generate"],
    ...overrides
  };
}

function policy(overrides: Partial<CompliancePolicyRule> = {}): CompliancePolicyRule {
  return {
    action: "resource.share",
    description: "Requires approval before sharing.",
    effect: "require_approval",
    id: "policy_unit",
    name: "Share approval",
    severity: "warning",
    status: "enabled",
    tenantId: undefined,
    ...overrides
  };
}

describe("enterprise RBAC and policy normalization", () => {
  it("merges local role permissions without dropping locked seed metadata", () => {
    const [normalized] = normalizeRoleMatrix({
      matrix: [
        roleMatrixItem({
          label: "Teacher Custom",
          permissions: ["resource.generate", "assignment.create"],
          role: "teacher"
        })
      ],
      seedRolePermissions: [
        roleMatrixItem({
          locked: true,
          permissions: ["resource.generate", "approval.submit"],
          role: "teacher"
        })
      ]
    });

    expect(normalized).toEqual({
      description: "teacher description",
      label: "Teacher Custom",
      locked: true,
      permissions: ["resource.generate", "approval.submit", "assignment.create"],
      role: "teacher"
    });
  });

  it("overlays tenant policies on top of seed policies", () => {
    const normalized = normalizeCompliancePolicies({
      fallbackPolicies: [policy({ organizationUnitIds: ["school_seed"] })],
      now,
      policies: [
        policy({
          id: "policy_unit",
          organizationUnitIds: ["school_a", "", "school_a"],
          status: undefined as unknown as CompliancePolicyRule["status"],
          tenantId: undefined
        }),
        policy({
          id: "policy_new",
          organizationUnitIds: [],
          status: undefined as unknown as CompliancePolicyRule["status"]
        })
      ],
      tenantId: "tenant_unit"
    });

    expect(normalized).toEqual([
      expect.objectContaining({
        approvalStatus: "approved",
        effectiveAt: now.toISOString(),
        id: "policy_unit",
        organizationUnitIds: ["school_a"],
        status: "enabled",
        tenantId: "tenant_unit",
        updatedAt: now.toISOString(),
        version: 1
      }),
      expect.objectContaining({
        id: "policy_new",
        organizationUnitIds: undefined,
        tenantId: "tenant_unit"
      })
    ]);
  });
});
