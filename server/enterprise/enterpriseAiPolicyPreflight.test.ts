import { describe, expect, it, vi } from "vitest";
import { defaultResourceInput } from "../../src/features/resource-generation/options";
import type {
  AuditAction,
  AuditLogEntry,
  CompliancePolicyRule,
  EnterpriseRole,
  EnterpriseSnapshot
} from "../../src/features/enterprise/types";
import { enterpriseSnapshot } from "../../src/features/enterprise/mockEnterpriseData";
import {
  buildAiGenerationPolicyPreflightDecision,
  runAiGenerationPolicyPreflightWorkflow
} from "./enterpriseAiPolicyPreflight";
import type { EnterpriseStateFile } from "./enterpriseStateTypes";

const actor = {
  id: "user_001",
  tenantId: "tenant_northview",
  name: "Owner",
  roles: ["owner"] as EnterpriseRole[],
  requestId: "req_ai_preflight"
};

function auditEntry(input: {
  action: AuditAction;
  actor: typeof actor;
  entityId?: string;
  entityType: AuditLogEntry["entityType"];
  metadata?: AuditLogEntry["metadata"];
}): AuditLogEntry {
  return {
    id: `audit_${input.action}`,
    tenantId: input.actor.tenantId,
    requestId: input.actor.requestId,
    actorId: input.actor.id,
    actorName: input.actor.name,
    actorRoles: [...input.actor.roles],
    action: input.action,
    entityType: input.entityType,
    entityId: input.entityId,
    metadata: input.metadata,
    createdAt: new Date().toISOString(),
    hash: "hash"
  };
}

describe("enterprise AI policy preflight", () => {
  it("allows normal resource generation with an auditable policy decision", () => {
    const result = buildAiGenerationPolicyPreflightDecision(defaultResourceInput, actor);

    expect(result.decision).toMatchObject({
      action: "resource.generate",
      allowed: true,
      effect: "allow",
      requiresApproval: false,
      requestId: "req_ai_preflight"
    });
    expect(result.decision.entityId).toBe(result.governance.provenance.inputFingerprint);
  });

  it("blocks copyright and verbatim requests before generation", () => {
    const result = buildAiGenerationPolicyPreflightDecision(
      {
        ...defaultResourceInput,
        topic: "Copy a verbatim textbook chapter into a worksheet"
      },
      actor
    );

    expect(result.decision.effect).toBe("block");
    expect(result.decision.allowed).toBe(false);
    expect(result.decision.ruleIds).toContain("copyright.permission_review");
  });

  it("applies tenant AI generation policy rules to reviewable preflight findings", () => {
    const snapshot = {
      ...(enterpriseSnapshot as EnterpriseSnapshot),
      compliancePolicies: [
        {
          id: "policy_ai_generation_preflight",
          tenantId: "tenant_northview",
          name: "AI generation preflight guard",
          description: "Unit-test AI generation guard.",
          action: "resource.generate",
          effect: "block",
          status: "enabled",
          severity: "critical"
        }
      ] satisfies CompliancePolicyRule[]
    };
    const result = buildAiGenerationPolicyPreflightDecision(
      {
        ...defaultResourceInput,
        topic: "Map"
      },
      actor,
      {
        snapshot
      }
    );

    expect(result.decision).toMatchObject({
      effect: "block",
      allowed: false,
      requiresApproval: false
    });
    expect(result.decision.ruleIds).toEqual(
      expect.arrayContaining(["topic.too_short", "policy_ai_generation_preflight"])
    );
    expect(result.decision.reasons).toContain(
      "Tenant policy \"AI generation preflight guard\" is active for AI generation preflight."
    );
  });

  it("ignores tenant AI generation policies that are not approved or not yet effective", () => {
    const snapshot = {
      ...(enterpriseSnapshot as EnterpriseSnapshot),
      compliancePolicies: [
        {
          id: "policy_ai_generation_draft",
          tenantId: "tenant_northview",
          name: "Draft AI generation guard",
          description: "Draft AI generation guard.",
          action: "resource.generate",
          effect: "block",
          status: "enabled",
          severity: "critical",
          approvalStatus: "pending_approval"
        },
        {
          id: "policy_ai_generation_future",
          tenantId: "tenant_northview",
          name: "Future AI generation guard",
          description: "Future AI generation guard.",
          action: "resource.generate",
          effect: "block",
          status: "enabled",
          severity: "critical",
          approvalStatus: "approved",
          effectiveAt: "2999-01-01T00:00:00.000Z"
        }
      ] satisfies CompliancePolicyRule[]
    };
    const result = buildAiGenerationPolicyPreflightDecision(
      {
        ...defaultResourceInput,
        topic: "Map"
      },
      actor,
      {
        snapshot
      }
    );

    expect(result.decision.effect).toBe("require_approval");
    expect(result.decision.ruleIds).not.toContain("policy_ai_generation_draft");
    expect(result.decision.ruleIds).not.toContain("policy_ai_generation_future");
  });

  it("records blocked preflight decisions with policy violations and audit metadata", async () => {
    let state: EnterpriseStateFile = {
      auditLog: [],
      schemaVersion: 1,
      snapshot: {
        ...(enterpriseSnapshot as EnterpriseSnapshot),
        policyDecisions: [],
        policyViolations: []
      },
      updatedAt: new Date().toISOString()
    };
    const updateState = vi.fn(async (mutator: (current: EnterpriseStateFile) => EnterpriseStateFile) => {
      state = mutator(state);
      return state;
    });

    const result = await runAiGenerationPolicyPreflightWorkflow({
      actor,
      dependencies: {
        createAuditLogEntry: (entryActor, action, entityType, entityId, metadata) =>
          auditEntry({
            action,
            actor: entryActor,
            entityId,
            entityType,
            metadata
          }),
        updateState
      },
      resourceInput: {
        ...defaultResourceInput,
        topic: "Medical advice dosage worksheet"
      }
    });

    expect(result.decision.effect).toBe("block");
    expect(result.snapshot.policyDecisions[0]?.id).toBe(result.decision.id);
    expect(result.snapshot.policyViolations[0]).toMatchObject({
      decisionId: result.decision.id,
      severity: "critical",
      status: "open"
    });
    expect(state.auditLog[0]).toMatchObject({
      action: "policy.decision.recorded",
      entityId: result.decision.id,
      metadata: {
        action: "resource.generate",
        effect: "block",
        policyRuleIds: "policy_ai_generation_preflight",
        workflow: "ai.generation.preflight"
      }
    });
  });

  it("uses the authoritative decision snapshot when repository state is stale", async () => {
    let state: EnterpriseStateFile = {
      auditLog: [],
      schemaVersion: 1,
      snapshot: {
        ...(enterpriseSnapshot as EnterpriseSnapshot),
        compliancePolicies: [
          {
            id: "policy_ai_generation_preflight",
            tenantId: "tenant_northview",
            name: "AI generation preflight guard",
            description: "Stale file-backed policy.",
            action: "resource.generate",
            effect: "block",
            status: "enabled",
            severity: "critical",
            approvalStatus: "approved"
          }
        ],
        policyDecisions: [],
        policyViolations: []
      },
      updatedAt: new Date().toISOString()
    };
    const decisionSnapshot = {
      ...(enterpriseSnapshot as EnterpriseSnapshot),
      compliancePolicies: [
        {
          id: "policy_ai_generation_preflight",
          tenantId: "tenant_northview",
          name: "AI generation preflight guard",
          description: "Authoritative PostgreSQL policy.",
          action: "resource.generate",
          effect: "allow",
          status: "enabled",
          severity: "info",
          approvalStatus: "approved",
          effectiveAt: "2026-06-17T16:00:00.000Z"
        }
      ] satisfies CompliancePolicyRule[]
    };
    const updateState = vi.fn(async (mutator: (current: EnterpriseStateFile) => EnterpriseStateFile) => {
      state = mutator(state);
      return state;
    });

    const result = await runAiGenerationPolicyPreflightWorkflow({
      actor,
      decisionSnapshot,
      dependencies: {
        createAuditLogEntry: (entryActor, action, entityType, entityId, metadata) =>
          auditEntry({
            action,
            actor: entryActor,
            entityId,
            entityType,
            metadata
          }),
        updateState
      },
      resourceInput: {
        ...defaultResourceInput,
        topic: "Map"
      }
    });

    expect(result.decision).toMatchObject({
      allowed: true,
      effect: "allow",
      requiresApproval: false
    });
    expect(state.snapshot.policyDecisions[0]).toMatchObject({
      effect: "allow",
      ruleIds: expect.arrayContaining(["policy_ai_generation_preflight"])
    });
    expect(state.snapshot.policyViolations).toEqual([]);
  });
});
