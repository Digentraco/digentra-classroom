import { describe, expect, it, vi } from "vitest";
import type {
  AuditLogEntry,
  CompliancePolicyRule,
  EnterpriseSnapshot,
  OrganizationUnit
} from "../../src/features/enterprise/types";
import type { EnterpriseStateFile } from "./enterpriseStateTypes";
import {
  runCompliancePolicyRuleUpdateWorkflow,
  type CompliancePolicyMutationActor,
  type CompliancePolicyRuleUpdateWorkflowDependencies
} from "./enterpriseCompliancePolicyMutation";

const now = "2026-06-15T12:00:00.000Z";

function actor(): CompliancePolicyMutationActor {
  return {
    id: "admin_unit",
    tenantId: "tenant_unit"
  };
}

function organizationUnit(overrides: Partial<OrganizationUnit> = {}): OrganizationUnit {
  return {
    adminUserIds: [],
    createdAt: now,
    gradeBands: ["Grade 4"],
    id: "school_unit",
    name: "School Unit",
    status: "active",
    studentLimit: 500,
    teacherSeatLimit: 50,
    type: "school",
    ...overrides
  };
}

function policyRule(overrides: Partial<CompliancePolicyRule> = {}): CompliancePolicyRule {
  return {
    action: "student.access",
    description: "Student access policy.",
    effect: "allow",
    id: "policy_rule_unit",
    name: "Student Access",
    severity: "info",
    status: "enabled",
    tenantId: "tenant_unit",
    ...overrides
  };
}

function stateFile(overrides: Partial<EnterpriseSnapshot> = {}): EnterpriseStateFile {
  return {
    auditLog: [],
    schemaVersion: 1,
    snapshot: {
      compliancePolicies: [policyRule()],
      organizationUnits: [organizationUnit()],
      tenant: {
        id: "tenant_unit"
      },
      ...overrides
    } as EnterpriseSnapshot,
    updatedAt: now
  };
}

function dependencies(
  stateRef: { state: EnterpriseStateFile },
  overrides: Partial<CompliancePolicyRuleUpdateWorkflowDependencies<CompliancePolicyMutationActor>> = {}
): CompliancePolicyRuleUpdateWorkflowDependencies<CompliancePolicyMutationActor> {
  return {
    assertTenantScoped: vi.fn((scopedActor, tenantId) => {
      expect(scopedActor.tenantId).toBe(tenantId);
    }),
    createAuditLogEntry: vi.fn(
      (auditActor, action, entityType, entityId, metadata): AuditLogEntry => ({
        action,
        actorId: auditActor.id,
        actorName: "Admin Unit",
        actorRoles: ["school_admin"],
        createdAt: now,
        entityId,
        entityType,
        id: "audit_policy_rule_updated",
        metadata,
        tenantId: auditActor.tenantId
      })
    ),
    loadState: async () => stateRef.state,
    now: () => now,
    updateState: async (mutator) => {
      stateRef.state = mutator(stateRef.state);
      return stateRef.state;
    },
    ...overrides
  };
}

describe("enterprise compliance policy mutation", () => {
  it("updates compliance policy rules with normalized organization scope and audit metadata", async () => {
    const stateRef = {
      state: stateFile({
        organizationUnits: [organizationUnit(), organizationUnit({ id: "school_two" })]
      })
    };

    const result = await runCompliancePolicyRuleUpdateWorkflow({
      actor: actor(),
      dependencies: dependencies(stateRef),
      request: {
        id: "policy_rule_unit",
        effect: "block",
        severity: "critical",
        status: "enabled",
        organizationUnitIds: ["school_unit", "school_unit", "school_two"]
      }
    });

    expect(result.compliancePolicies[0]).toMatchObject({
      effect: "block",
      organizationUnitIds: ["school_unit", "school_two"],
      severity: "critical",
      status: "enabled",
      updatedAt: now
    });
    expect(stateRef.state.auditLog[0]).toMatchObject({
      action: "policy.rule.updated",
      entityId: "policy_rule_unit",
      metadata: {
        effect: "block",
        organizationUnitIds: "school_unit,school_two",
        severity: "critical",
        status: "enabled"
      }
    });
  });

  it("rechecks live organization unit scope before writing policy audit", async () => {
    const stateRef = {
      state: stateFile()
    };
    const createAuditLogEntry = vi.fn(
      (auditActor, action, entityType, entityId, metadata): AuditLogEntry => ({
        action,
        actorId: auditActor.id,
        actorName: "Admin Unit",
        actorRoles: ["school_admin"],
        createdAt: now,
        entityId,
        entityType,
        id: "audit_policy_rule_updated",
        metadata,
        tenantId: auditActor.tenantId
      })
    );

    await expect(
      runCompliancePolicyRuleUpdateWorkflow({
        actor: actor(),
        dependencies: dependencies(stateRef, {
          createAuditLogEntry,
          updateState: async (mutator) => {
            stateRef.state = {
              ...stateRef.state,
              snapshot: {
                ...stateRef.state.snapshot,
                organizationUnits: []
              } as EnterpriseSnapshot
            };
            stateRef.state = mutator(stateRef.state);
            return stateRef.state;
          }
        }),
        request: {
          id: "policy_rule_unit",
          effect: "block",
          severity: "critical",
          status: "enabled",
          organizationUnitIds: ["school_unit"]
        }
      })
    ).rejects.toThrow("One or more organization units were not found.");
    expect(createAuditLogEntry).not.toHaveBeenCalled();
  });
});
