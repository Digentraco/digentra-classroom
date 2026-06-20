import { afterEach, describe, expect, it, vi } from "vitest";
import type {
  AuditLogEntry,
  CompliancePolicyRule,
  EnterpriseSnapshot,
  OrganizationUnit,
  UpdateCompliancePolicyRuleInput
} from "../../src/features/enterprise/types";
import type { EnterpriseStateFile } from "./enterpriseStateTypes";
import {
  runCompliancePolicyRuleUpdateWorkflow,
  type CompliancePolicyMutationActor,
  type CompliancePolicyRuleUpdateWorkflowDependencies
} from "./enterpriseCompliancePolicyMutation";

const now = "2026-06-15T12:00:00.000Z";

afterEach(() => {
  vi.unstubAllEnvs();
});

function actor(): CompliancePolicyMutationActor {
  return {
    id: "admin_unit",
    name: "Admin Unit",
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
  it("rejects malformed compliance policy rule input before state access", async () => {
    const stateRef = {
      state: stateFile()
    };
    const loadState = vi.fn(async () => stateRef.state);
    const updateState = vi.fn(
      async (mutator: (state: EnterpriseStateFile) => EnterpriseStateFile) => {
        stateRef.state = mutator(stateRef.state);
        return stateRef.state;
      }
    );
    const createAuditLogEntry = vi.fn();

    await expect(
      runCompliancePolicyRuleUpdateWorkflow({
        actor: actor(),
        dependencies: dependencies(stateRef, {
          createAuditLogEntry,
          loadState,
          updateState
        }),
        request: {
          id: "../policy_rule_unit",
          effect: "permit",
          severity: "critical",
          status: "enabled",
          approvalStatus: "approved",
          effectiveAt: "tomorrow",
          changeSummary: "Escalate\u0000access.",
          organizationUnitIds: ["school_unit", "../tenant_escape"],
          rollbackVersion: 0,
          tenantId: "tenant_escape"
        } as unknown as UpdateCompliancePolicyRuleInput
      })
    ).rejects.toMatchObject({
      message: expect.stringContaining("Enterprise compliance policy rule input is invalid"),
      status: 400
    });

    expect(loadState).not.toHaveBeenCalled();
    expect(updateState).not.toHaveBeenCalled();
    expect(createAuditLogEntry).not.toHaveBeenCalled();
  });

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
        approvalStatus: "approved",
        effectiveAt: "2026-06-20T09:00:00.000Z",
        changeSummary: "Escalate student access enforcement.",
        organizationUnitIds: ["school_unit", "school_unit", "school_two"]
      }
    });

    expect(result.compliancePolicies[0]).toMatchObject({
      effect: "block",
      organizationUnitIds: ["school_unit", "school_two"],
      severity: "critical",
      status: "enabled",
      version: 2,
      previousVersion: 1,
      approvalStatus: "approved",
      effectiveAt: "2026-06-20T09:00:00.000Z",
      approvedAt: now,
      approvedByName: "Admin Unit",
      changeSummary: "Escalate student access enforcement.",
      updatedAt: now
    });
    expect(result.compliancePolicies[0].versionHistory).toEqual([
      expect.objectContaining({
        effect: "allow",
        severity: "info",
        status: "enabled",
        version: 1
      })
    ]);
    expect(stateRef.state.auditLog[0]).toMatchObject({
      action: "policy.rule.updated",
      entityId: "policy_rule_unit",
      metadata: {
        approvalStatus: "approved",
        approvedByName: "Admin Unit",
        changeSummary: "Escalate student access enforcement.",
        effect: "block",
        effectiveAt: "2026-06-20T09:00:00.000Z",
        organizationUnitIds: "school_unit,school_two",
        previousVersion: "1",
        severity: "critical",
        status: "enabled",
        version: "2"
      }
    });
  });

  it("rolls policy rules forward from a retained version snapshot", async () => {
    const stateRef = {
      state: stateFile({
        compliancePolicies: [
          policyRule({
            effect: "block",
            organizationUnitIds: ["school_two"],
            severity: "critical",
            version: 3,
            versionHistory: [
              {
                approvalStatus: "approved",
                createdAt: "2026-06-13T12:00:00.000Z",
                effect: "allow",
                organizationUnitIds: ["school_unit"],
                severity: "info",
                status: "enabled",
                version: 1
              }
            ]
          })
        ],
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
        approvalStatus: "approved",
        rollbackVersion: 1,
        changeSummary: "Restore v1 student access policy."
      }
    });

    expect(result.compliancePolicies[0]).toMatchObject({
      effect: "allow",
      organizationUnitIds: ["school_unit"],
      previousVersion: 3,
      rollbackVersion: 1,
      severity: "info",
      status: "enabled",
      version: 4
    });
    expect(result.compliancePolicies[0].versionHistory).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ version: 1, effect: "allow" }),
        expect.objectContaining({ version: 3, effect: "block" })
      ])
    );
    expect(stateRef.state.auditLog[0]).toMatchObject({
      metadata: {
        changeSummary: "Restore v1 student access policy.",
        effect: "allow",
        rollbackTargetStatus: "enabled",
        rollbackVersion: "1",
        version: "4"
      }
    });
  });

  it("updates policy lifecycle from the authoritative snapshot when file state is stale", async () => {
    const stateRef = {
      state: stateFile({
        compliancePolicies: [
          policyRule({
            effect: "allow",
            severity: "info",
            version: 1
          })
        ]
      })
    };
    const baseSnapshot = {
      ...stateRef.state.snapshot,
      compliancePolicies: [
        policyRule({
          effect: "block",
          severity: "critical",
          version: 4,
          previousVersion: 3,
          changeSummary: "Current PostgreSQL policy state."
        })
      ]
    } as EnterpriseSnapshot;

    const result = await runCompliancePolicyRuleUpdateWorkflow({
      actor: actor(),
      baseSnapshot,
      dependencies: dependencies(stateRef),
      request: {
        id: "policy_rule_unit",
        effect: "allow",
        severity: "info",
        status: "enabled",
        approvalStatus: "approved",
        changeSummary: "Allow short classroom-safe prompts."
      }
    });

    expect(result.compliancePolicies[0]).toMatchObject({
      effect: "allow",
      previousVersion: 4,
      severity: "info",
      version: 5
    });
    expect(stateRef.state.snapshot.compliancePolicies[0]).toMatchObject({
      effect: "allow",
      previousVersion: 4,
      version: 5
    });
    expect(stateRef.state.auditLog[0]).toMatchObject({
      metadata: {
        changeSummary: "Allow short classroom-safe prompts.",
        previousVersion: "4",
        version: "5"
      }
    });
  });

  it("persists production compliance policy rule updates through PostgreSQL authority without file state access", async () => {
    vi.stubEnv("APP_ENV", "production");
    vi.stubEnv("ENTERPRISE_STATE_BACKEND", "postgres");

    const stateRef = {
      state: stateFile()
    };
    const baseSnapshot = stateFile({
      compliancePolicies: [
        policyRule({
          effect: "allow",
          severity: "info",
          version: 7
        })
      ],
      organizationUnits: [organizationUnit()]
    }).snapshot;
    const loadState = vi.fn(async () => {
      throw new Error("production compliance policy update must not load JSON state");
    });
    const updateState = vi.fn(async () => {
      throw new Error("production compliance policy update must not write JSON state");
    });
    const persistCompliancePolicyRuleUpdateToPostgres = vi.fn(
      async ({ snapshot }: { auditLog: AuditLogEntry[]; snapshot: EnterpriseSnapshot }) =>
        snapshot
    );

    const result = await runCompliancePolicyRuleUpdateWorkflow({
      actor: actor(),
      baseSnapshot,
      dependencies: dependencies(stateRef, {
        loadState,
        persistCompliancePolicyRuleUpdateToPostgres,
        updateState
      }),
      request: {
        id: "policy_rule_unit",
        effect: "block",
        severity: "critical",
        status: "enabled",
        approvalStatus: "approved",
        changeSummary: "Require strict student data handling.",
        organizationUnitIds: ["school_unit"]
      }
    });

    expect(loadState).not.toHaveBeenCalled();
    expect(updateState).not.toHaveBeenCalled();
    expect(persistCompliancePolicyRuleUpdateToPostgres).toHaveBeenCalledTimes(1);
    expect(persistCompliancePolicyRuleUpdateToPostgres).toHaveBeenCalledWith({
      auditLog: [
        expect.objectContaining({
          action: "policy.rule.updated",
          entityId: "policy_rule_unit",
          entityType: "policy",
          tenantId: "tenant_unit"
        })
      ],
      snapshot: expect.objectContaining({
        compliancePolicies: [
          expect.objectContaining({
            effect: "block",
            previousVersion: 7,
            severity: "critical",
            version: 8
          })
        ]
      })
    });
    expect(result.compliancePolicies[0]).toMatchObject({
      effect: "block",
      previousVersion: 7,
      severity: "critical",
      version: 8
    });
  });

  it("requires PostgreSQL authority before production compliance policy rule state access", async () => {
    vi.stubEnv("APP_ENV", "production");
    vi.stubEnv("ENTERPRISE_STATE_BACKEND", "postgres");

    const stateRef = {
      state: stateFile()
    };
    const loadState = vi.fn(async () => {
      throw new Error("loadState should not run without compliance policy authority.");
    });
    const updateState = vi.fn(async () => {
      throw new Error("updateState should not run without compliance policy authority.");
    });
    const createAuditLogEntry = vi.fn(() => {
      throw new Error("createAuditLogEntry should not run without compliance policy authority.");
    });

    await expect(
      runCompliancePolicyRuleUpdateWorkflow({
        actor: actor(),
        dependencies: dependencies(stateRef, {
          createAuditLogEntry,
          loadState,
          persistCompliancePolicyRuleUpdateToPostgres: vi.fn(),
          updateState
        }),
        request: {
          id: "policy_rule_unit",
          effect: "block",
          severity: "critical",
          status: "enabled"
        }
      })
    ).rejects.toMatchObject({
      message:
        "PostgreSQL-authoritative compliance policy rule update requires a PostgreSQL-backed base snapshot and persistence dependency.",
      status: 503
    });

    expect(loadState).not.toHaveBeenCalled();
    expect(updateState).not.toHaveBeenCalled();
    expect(createAuditLogEntry).not.toHaveBeenCalled();
  });

  it("rejects malformed compliance policy actors before state access", async () => {
    const stateRef = {
      state: stateFile()
    };
    const loadState = vi.fn(async () => {
      throw new Error("loadState should not run for invalid compliance policy actor.");
    });
    const updateState = vi.fn(async () => {
      throw new Error("updateState should not run for invalid compliance policy actor.");
    });
    const createAuditLogEntry = vi.fn(() => {
      throw new Error("createAuditLogEntry should not run for invalid compliance policy actor.");
    });

    await expect(
      runCompliancePolicyRuleUpdateWorkflow({
        actor: {
          id: "../admin_unit",
          name: "",
          tenantId: "tenant_unit"
        } as CompliancePolicyMutationActor,
        dependencies: dependencies(stateRef, {
          createAuditLogEntry,
          loadState,
          updateState
        }),
        request: {
          id: "policy_rule_unit",
          effect: "block",
          severity: "critical",
          status: "enabled"
        }
      })
    ).rejects.toMatchObject({
      message: expect.stringContaining("Enterprise compliance policy rule actor is invalid"),
      status: 400
    });

    expect(loadState).not.toHaveBeenCalled();
    expect(updateState).not.toHaveBeenCalled();
    expect(createAuditLogEntry).not.toHaveBeenCalled();
  });

  it("rejects cross-tenant compliance policy rule base snapshots before state access", async () => {
    const stateRef = {
      state: stateFile()
    };
    const baseSnapshot = stateFile({
      tenant: {
        ...stateRef.state.snapshot.tenant,
        id: "tenant_escape"
      }
    }).snapshot;
    const assertTenantScoped = vi.fn();
    const loadState = vi.fn(async () => {
      throw new Error("loadState should not run for cross-tenant compliance policy base.");
    });
    const updateState = vi.fn(async () => {
      throw new Error("updateState should not run for cross-tenant compliance policy base.");
    });
    const createAuditLogEntry = vi.fn(() => {
      throw new Error("createAuditLogEntry should not run for cross-tenant compliance policy base.");
    });

    await expect(
      runCompliancePolicyRuleUpdateWorkflow({
        actor: actor(),
        baseSnapshot,
        dependencies: dependencies(stateRef, {
          assertTenantScoped,
          createAuditLogEntry,
          loadState,
          updateState
        }),
        request: {
          id: "policy_rule_unit",
          effect: "block",
          severity: "critical",
          status: "enabled"
        }
      })
    ).rejects.toMatchObject({
      message: "Compliance policy rule base snapshot is not scoped to the acting tenant.",
      status: 403
    });

    expect(assertTenantScoped).not.toHaveBeenCalled();
    expect(loadState).not.toHaveBeenCalled();
    expect(updateState).not.toHaveBeenCalled();
    expect(createAuditLogEntry).not.toHaveBeenCalled();
  });

  it("rejects cross-tenant persisted production compliance policy rule snapshots", async () => {
    vi.stubEnv("APP_ENV", "production");
    vi.stubEnv("ENTERPRISE_STATE_BACKEND", "postgres");

    const stateRef = {
      state: stateFile()
    };
    const baseSnapshot = stateFile({
      compliancePolicies: [
        policyRule({
          version: 7
        })
      ]
    }).snapshot;
    const loadState = vi.fn(async () => {
      throw new Error("production compliance policy update must not load JSON state");
    });
    const updateState = vi.fn(async () => {
      throw new Error("production compliance policy update must not write JSON state");
    });
    const persistCompliancePolicyRuleUpdateToPostgres = vi.fn(
      async ({ snapshot }: { auditLog: AuditLogEntry[]; snapshot: EnterpriseSnapshot }) => ({
        ...snapshot,
        tenant: {
          ...snapshot.tenant,
          id: "tenant_escape"
        }
      })
    );

    await expect(
      runCompliancePolicyRuleUpdateWorkflow({
        actor: actor(),
        baseSnapshot,
        dependencies: dependencies(stateRef, {
          loadState,
          persistCompliancePolicyRuleUpdateToPostgres,
          updateState
        }),
        request: {
          id: "policy_rule_unit",
          effect: "block",
          severity: "critical",
          status: "enabled"
        }
      })
    ).rejects.toMatchObject({
      message: "Persisted compliance policy rule snapshot is not scoped to the acting tenant.",
      status: 403
    });

    expect(loadState).not.toHaveBeenCalled();
    expect(updateState).not.toHaveBeenCalled();
    expect(persistCompliancePolicyRuleUpdateToPostgres).toHaveBeenCalledTimes(1);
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

  it("rejects cross-tenant compliance policy rule live state before audit or persistence", async () => {
    const stateRef = {
      state: stateFile()
    };
    const createAuditLogEntry = vi.fn(() => {
      throw new Error("createAuditLogEntry should not run for cross-tenant compliance policy live state.");
    });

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
                tenant: {
                  ...stateRef.state.snapshot.tenant,
                  id: "tenant_escape"
                }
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
          status: "enabled"
        }
      })
    ).rejects.toMatchObject({
      message: "Compliance policy rule live snapshot is not scoped to the acting tenant.",
      status: 403
    });
    expect(createAuditLogEntry).not.toHaveBeenCalled();
  });
});
