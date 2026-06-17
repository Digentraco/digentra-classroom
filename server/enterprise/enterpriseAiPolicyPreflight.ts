import { randomUUID } from "node:crypto";
import { evaluateGeneratedResourceGovernance } from "../../src/features/resource-generation/resourceGovernance";
import type {
  ResourceGovernanceFlag,
  ResourceGovernanceMetadata,
  ResourceInput
} from "../../src/features/resource-generation/types";
import type {
  AuditAction,
  AuditLogEntry,
  EnterpriseSnapshot,
  PolicyDecision,
  PolicyRuleEffect
} from "../../src/features/enterprise/types";
import type { EnterpriseStateFile } from "./enterpriseStateTypes";
import {
  createPolicyViolation,
  type PolicyDecisionActor
} from "./enterprisePolicyDecision";

const blockBeforeGenerationFlagCodes = new Set([
  "copyright.permission_review",
  "professional_advice_scope",
  "sensitive_content_review"
]);

export interface AiGenerationPolicyPreflightResult {
  decision: PolicyDecision;
  governance: ResourceGovernanceMetadata;
  snapshot: EnterpriseSnapshot;
}

export interface AiGenerationPolicyPreflightDependencies<
  Actor extends PolicyDecisionActor
> {
  createAuditLogEntry: (
    actor: Actor,
    action: AuditAction,
    entityType: AuditLogEntry["entityType"],
    entityId?: string,
    metadata?: AuditLogEntry["metadata"]
  ) => AuditLogEntry;
  updateState: (
    mutator: (state: EnterpriseStateFile) => EnterpriseStateFile
  ) => Promise<EnterpriseStateFile>;
}

function blocksGeneration(flag: ResourceGovernanceFlag): boolean {
  return flag.severity === "critical" || blockBeforeGenerationFlagCodes.has(flag.code);
}

function preflightEffectForGovernance(
  governance: ResourceGovernanceMetadata
): PolicyRuleEffect {
  if (governance.flags.some(blocksGeneration)) {
    return "block";
  }

  if (governance.flags.some((flag) => flag.severity === "warning")) {
    return "require_approval";
  }

  return "allow";
}

function preflightReasons(governance: ResourceGovernanceMetadata): string[] {
  const actionableFlags = governance.flags.filter(
    (flag) => flag.severity !== "info" || blockBeforeGenerationFlagCodes.has(flag.code)
  );

  if (actionableFlags.length) {
    return actionableFlags.map((flag) => flag.message);
  }

  return ["AI generation preflight passed."];
}

export function buildAiGenerationPolicyPreflightDecision(
  input: ResourceInput,
  actor: PolicyDecisionActor
): { decision: PolicyDecision; governance: ResourceGovernanceMetadata } {
  const governance = evaluateGeneratedResourceGovernance(input);
  const effect = preflightEffectForGovernance(governance);

  return {
    decision: {
      id: `policy_decision_ai_preflight_${Date.now()}_${randomUUID().slice(0, 8)}`,
      tenantId: actor.tenantId,
      requestId: actor.requestId,
      action: "resource.generate",
      effect,
      allowed: effect === "allow",
      requiresApproval: effect === "require_approval",
      actorId: actor.id,
      actorName: actor.name,
      entityType: "resource",
      entityId: governance.provenance.inputFingerprint,
      ruleIds: governance.flags.map((flag) => flag.code),
      reasons: preflightReasons(governance),
      createdAt: governance.checkedAt
    },
    governance
  };
}

export async function runAiGenerationPolicyPreflightWorkflow<
  Actor extends PolicyDecisionActor
>(input: {
  actor: Actor;
  dependencies: AiGenerationPolicyPreflightDependencies<Actor>;
  resourceInput: ResourceInput;
}): Promise<AiGenerationPolicyPreflightResult> {
  const { decision, governance } = buildAiGenerationPolicyPreflightDecision(
    input.resourceInput,
    input.actor
  );

  const state = await input.dependencies.updateState((currentState) => {
    const violation =
      decision.effect === "block"
        ? createPolicyViolation(decision, currentState.snapshot)
        : undefined;

    return {
      ...currentState,
      snapshot: {
        ...currentState.snapshot,
        policyDecisions: [decision, ...currentState.snapshot.policyDecisions],
        policyViolations: violation
          ? [violation, ...currentState.snapshot.policyViolations]
          : currentState.snapshot.policyViolations
      },
      auditLog: [
        input.dependencies.createAuditLogEntry(
          input.actor,
          "policy.decision.recorded",
          "policy",
          decision.id,
          {
            action: decision.action,
            effect: decision.effect,
            allowed: decision.allowed,
            entityType: decision.entityType,
            entityId: decision.entityId || null,
            inputFingerprint: governance.provenance.inputFingerprint,
            promptPolicyVersion: governance.provenance.promptPolicyVersion,
            resourceType: input.resourceInput.resourceType,
            ruleIds: decision.ruleIds.join(","),
            workflow: "ai.generation.preflight"
          }
        ),
        ...currentState.auditLog
      ]
    };
  });

  return {
    decision,
    governance,
    snapshot: state.snapshot
  };
}
