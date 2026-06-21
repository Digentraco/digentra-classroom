import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { enterpriseSnapshot } from "../../src/features/enterprise/mockEnterpriseData";
import type {
  AuditLogEntry,
  CompliancePolicyRule,
  EnterpriseSnapshot,
  PolicyDecision
} from "../../src/features/enterprise/types";
import {
  applyEnterprisePolicyDecision,
  createPolicyViolation,
  evaluatePolicyDecision,
  recordEnterprisePolicyDecision,
  type PolicyDecisionActor
} from "./enterprisePolicyDecision";
import type { EnterpriseStateFile } from "./enterpriseStateTypes";

const now = new Date("2026-06-15T12:00:00.000Z");

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function snapshot(overrides: Partial<EnterpriseSnapshot> = {}): EnterpriseSnapshot {
  return {
    ...clone(enterpriseSnapshot),
    ...overrides
  };
}

function actor(overrides: Partial<PolicyDecisionActor> = {}): PolicyDecisionActor {
  return {
    id: "actor_unit",
    name: "Unit Teacher",
    requestId: "request_unit",
    roles: ["teacher"],
    tenantId: enterpriseSnapshot.tenant.id,
    ...overrides
  };
}

function rule(overrides: Partial<CompliancePolicyRule> = {}): CompliancePolicyRule {
  return {
    action: "assignment.deliver",
    description: "Unit policy rule",
    effect: "block",
    id: "policy_unit",
    name: "Unit policy",
    severity: "critical",
    status: "enabled",
    tenantId: enterpriseSnapshot.tenant.id,
    ...overrides
  };
}

function auditEntry(input: {
  actor: PolicyDecisionActor;
  action: AuditLogEntry["action"];
  entityType: AuditLogEntry["entityType"];
  entityId?: string;
  metadata?: AuditLogEntry["metadata"];
}): AuditLogEntry {
  return {
    id: "audit_unit",
    tenantId: input.actor.tenantId,
    actorId: input.actor.id,
    actorName: input.actor.name,
    actorRoles: input.actor.roles,
    action: input.action,
    entityType: input.entityType,
    entityId: input.entityId,
    createdAt: now.toISOString(),
    requestId: input.actor.requestId,
    metadata: input.metadata
  };
}

describe("enterprise policy decision", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(now);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("requires approval for school-wide sharing when tenant policy enforces review", () => {
    const decision = evaluatePolicyDecision(
      snapshot({
        compliancePolicies: [
          rule({
            action: "resource.share",
            effect: "require_approval",
            id: "policy_share_review",
            organizationUnitIds: ["school_unit"],
            severity: "warning"
          })
        ],
        securityPolicy: {
          ...enterpriseSnapshot.securityPolicy,
          requireApprovalBeforeSharing: true
        }
      }),
      actor(),
      "resource.share",
      {
        entityType: "resource",
        organizationUnitId: "school_unit"
      }
    );

    expect(decision).toMatchObject({
      action: "resource.share",
      allowed: false,
      createdAt: now.toISOString(),
      effect: "require_approval",
      requiresApproval: true,
      ruleIds: ["policy_share_review"]
    });
    expect(decision.reasons).toContain(
      "Tenant policy requires curriculum approval before school-wide sharing."
    );
  });

  it("blocks student self-access when tenant policy disables it", () => {
    const decision = evaluatePolicyDecision(
      snapshot({
        securityPolicy: {
          ...enterpriseSnapshot.securityPolicy,
          allowStudentSelfAccess: false
        }
      }),
      actor({ roles: ["student"] }),
      "student.access",
      {
        entityType: "student",
        entityId: "student_unit"
      }
    );

    expect(decision).toMatchObject({
      action: "student.access",
      allowed: false,
      effect: "block",
      requiresApproval: false
    });
    expect(decision.reasons).toEqual(["Student self-access is disabled for this tenant."]);
  });

  it("creates a critical violation from the matching blocking policy rule", () => {
    const currentSnapshot = snapshot({
      compliancePolicies: [
        rule({
          id: "policy_delivery_resource_required",
          organizationUnitIds: ["school_unit"],
          severity: "critical"
        })
      ],
      securityPolicy: {
        ...enterpriseSnapshot.securityPolicy,
        allowStudentSelfAccess: true,
        requireApprovalBeforeSharing: false
      }
    });
    const decision = evaluatePolicyDecision(
      currentSnapshot,
      actor(),
      "assignment.deliver",
      {
        entityType: "assignment",
        entityId: "assignment_unit",
        hasResource: false,
        organizationUnitId: "school_unit"
      }
    );
    const violation = createPolicyViolation(decision, currentSnapshot);

    expect(decision).toMatchObject({
      effect: "block",
      ruleIds: ["policy_delivery_resource_required"]
    });
    expect(violation).toMatchObject({
      action: "assignment.deliver",
      decisionId: decision.id,
      entityId: "assignment_unit",
      severity: "critical",
      status: "open"
    });
    expect(violation.reasons).toEqual([
      "Assignment must include an attached resource before student delivery."
    ]);
  });

  it("does not attach out-of-scope policy rule ids to generated decisions", () => {
    const decision = evaluatePolicyDecision(
      snapshot({
        compliancePolicies: [
          rule({
            action: "resource.share",
            effect: "require_approval",
            id: "policy_other_school",
            organizationUnitIds: ["other_school"],
            severity: "warning"
          })
        ],
        securityPolicy: {
          ...enterpriseSnapshot.securityPolicy,
          requireApprovalBeforeSharing: true
        }
      }),
      actor(),
      "resource.share",
      {
        entityType: "resource",
        organizationUnitId: "school_unit"
      }
    );

    expect(decision.effect).toBe("require_approval");
    expect(decision.ruleIds).toEqual([]);
  });

  it("ignores policy rules that are not approved or not yet effective", () => {
    const decision = evaluatePolicyDecision(
      snapshot({
        compliancePolicies: [
          rule({
            action: "resource.share",
            approvalStatus: "draft",
            effect: "block",
            id: "policy_share_draft"
          }),
          rule({
            action: "resource.share",
            approvalStatus: "approved",
            effect: "block",
            effectiveAt: "2999-01-01T00:00:00.000Z",
            id: "policy_share_future"
          })
        ],
        securityPolicy: {
          ...enterpriseSnapshot.securityPolicy,
          requireApprovalBeforeSharing: false
        }
      }),
      actor(),
      "resource.share",
      {
        entityType: "resource",
        organizationUnitId: "school_unit"
      }
    );

    expect(decision.effect).toBe("allow");
    expect(decision.ruleIds).toEqual([]);
  });

  it("records applied blocking decisions with violation and audit metadata", async () => {
    let state: EnterpriseStateFile = {
      schemaVersion: 1,
      updatedAt: now.toISOString(),
      snapshot: snapshot({
        compliancePolicies: [
          rule({
            id: "policy_delivery_resource_required",
            organizationUnitIds: ["school_unit"],
            severity: "critical"
          })
        ],
        policyDecisions: [],
        policyViolations: [],
        securityPolicy: {
          ...enterpriseSnapshot.securityPolicy,
          allowStudentSelfAccess: true,
          requireApprovalBeforeSharing: false
        }
      }),
      auditLog: []
    };
    const policyActor = actor();

    const decision = await applyEnterprisePolicyDecision({
      action: "assignment.deliver",
      actor: policyActor,
      context: {
        entityType: "assignment",
        entityId: "assignment_unit",
        hasResource: false,
        organizationUnitId: "school_unit"
      },
      dependencies: {
        createAuditLogEntry: (
          entryActor,
          action,
          entityType,
          entityId,
          metadata
        ) => auditEntry({ actor: entryActor, action, entityType, entityId, metadata }),
        loadState: async () => state,
        updateState: async (mutator) => {
          state = mutator(state);
          return state;
        }
      }
    });

    expect(decision.effect).toBe("block");
    expect(state.snapshot.policyDecisions[0]).toMatchObject<Partial<PolicyDecision>>({
      id: decision.id,
      action: "assignment.deliver",
      entityId: "assignment_unit"
    });
    expect(state.snapshot.policyViolations[0]).toMatchObject({
      decisionId: decision.id,
      severity: "critical",
      status: "open"
    });
    expect(state.auditLog[0]).toMatchObject({
      action: "policy.decision.recorded",
      entityId: decision.id,
      metadata: {
        action: "assignment.deliver",
        allowed: false,
        effect: "block",
        entityId: "assignment_unit",
        entityType: "assignment",
        ruleIds: "policy_delivery_resource_required"
      }
    });
  });

  it("projects route actor metadata before applying policy decisions", async () => {
    let state: EnterpriseStateFile = {
      schemaVersion: 1,
      updatedAt: now.toISOString(),
      snapshot: snapshot({
        policyDecisions: [],
        policyViolations: [],
        securityPolicy: {
          ...enterpriseSnapshot.securityPolicy,
          allowStudentSelfAccess: true,
          requireApprovalBeforeSharing: false
        }
      }),
      auditLog: []
    };
    const routeActor = {
      ...actor(),
      email: "teacher@school.example",
      ipAddress: "127.0.0.1",
      roleOverride: "teacher",
      sessionId: "session_unit",
      userAgent: "enterprise-smoke"
    } as PolicyDecisionActor & {
      email: string;
      ipAddress: string;
      roleOverride: string;
      sessionId: string;
      userAgent: string;
    };

    const decision = await applyEnterprisePolicyDecision({
      action: "assignment.deliver",
      actor: routeActor,
      context: {
        entityType: "assignment",
        entityId: "assignment_unit",
        hasResource: true,
        organizationUnitId: "school_unit"
      },
      dependencies: {
        createAuditLogEntry: (
          entryActor,
          action,
          entityType,
          entityId,
          metadata
        ) => {
          const auditActor = entryActor as unknown as Record<string, unknown>;
          expect(auditActor.email).toBeUndefined();
          expect(auditActor.ipAddress).toBeUndefined();
          expect(auditActor.userAgent).toBeUndefined();
          return auditEntry({ actor: entryActor, action, entityType, entityId, metadata });
        },
        loadState: async () => state,
        updateState: async (mutator) => {
          state = mutator(state);
          return state;
        }
      }
    });

    expect(decision).toMatchObject({
      actorId: routeActor.id,
      actorName: routeActor.name,
      allowed: true,
      effect: "allow"
    });
    expect(state.snapshot.policyDecisions[0]).toMatchObject({
      actorId: routeActor.id,
      actorName: routeActor.name,
      requestId: routeActor.requestId
    });
  });

  it("rejects malformed policy actions before state access", async () => {
    const loadState = vi.fn(async () => {
      throw new Error("policy decision state should not be loaded for malformed input");
    });
    const updateState = vi.fn();

    await expect(
      applyEnterprisePolicyDecision({
        action: "resource.delete" as never,
        actor: actor(),
        context: {
          entityType: "resource",
          entityId: "resource_unit"
        },
        dependencies: {
          createAuditLogEntry: (
            entryActor,
            action,
            entityType,
            entityId,
            metadata
          ) => auditEntry({ actor: entryActor, action, entityType, entityId, metadata }),
          loadState,
          updateState
        }
      })
    ).rejects.toMatchObject({
      status: 400,
      message: expect.stringContaining("Enterprise policy action is invalid")
    });
    expect(loadState).not.toHaveBeenCalled();
    expect(updateState).not.toHaveBeenCalled();
  });

  it("rejects cross-tenant live state before policy decision writes", async () => {
    const currentState: EnterpriseStateFile = {
      schemaVersion: 1,
      updatedAt: now.toISOString(),
      snapshot: snapshot({
        tenant: {
          ...enterpriseSnapshot.tenant,
          id: "tenant_other"
        }
      }),
      auditLog: []
    };
    const updateState = vi.fn();

    await expect(
      applyEnterprisePolicyDecision({
        action: "student.access",
        actor: actor(),
        context: {
          entityType: "student",
          entityId: "student_unit"
        },
        dependencies: {
          createAuditLogEntry: (
            entryActor,
            action,
            entityType,
            entityId,
            metadata
          ) => auditEntry({ actor: entryActor, action, entityType, entityId, metadata }),
          loadState: async () => currentState,
          updateState
        }
      })
    ).rejects.toMatchObject({
      status: 403,
      message: "Cross-tenant policy decision state access rejected."
    });
    expect(updateState).not.toHaveBeenCalled();
  });

  it("rejects externally supplied cross-tenant policy decisions before state mutation", async () => {
    const decision = {
      ...evaluatePolicyDecision(
        snapshot(),
        actor(),
        "student.access",
        {
          entityType: "student",
          entityId: "student_unit"
        }
      ),
      tenantId: "tenant_other"
    };
    const updateState = vi.fn();

    await expect(
      recordEnterprisePolicyDecision({
        actor: actor(),
        decision,
        dependencies: {
          createAuditLogEntry: (
            entryActor,
            action,
            entityType,
            entityId,
            metadata
          ) => auditEntry({ actor: entryActor, action, entityType, entityId, metadata }),
          updateState
        }
      })
    ).rejects.toMatchObject({
      status: 403,
      message: "Cross-tenant policy decision write rejected."
    });
    expect(updateState).not.toHaveBeenCalled();
  });
});
