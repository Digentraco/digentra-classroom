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
  CompliancePolicyRule,
  EnterpriseSnapshot,
  PolicyDecision,
  PolicyRuleEffect,
  PolicySeverity,
  PolicyViolation
} from "../../src/features/enterprise/types";
import { isCompliancePolicyRuleEnforceable } from "../../src/features/enterprise/enterpriseCompliancePolicyLifecycle";
import type { EnterpriseStateFile } from "./enterpriseStateTypes";
import type { PolicyDecisionActor } from "./enterprisePolicyDecision";
import { EnterpriseRepositoryError } from "./enterpriseErrors";
import { validateAiGenerationPolicyPreflightResourceInput } from "./enterpriseAiPolicyPreflightValidation";
import {
  isEnterpriseProductionRuntime,
  shouldUsePostgresEnterpriseState
} from "./enterpriseRuntimeBackend";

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

export interface AiGenerationPolicyPreflightActor extends PolicyDecisionActor {
  organizationUnitId?: string;
}

interface AiGenerationPolicyPreflightBuild {
  decision: PolicyDecision;
  governance: ResourceGovernanceMetadata;
  policyRules: CompliancePolicyRule[];
}

export interface AiGenerationPolicyPreflightDependencies<
  Actor extends PolicyDecisionActor
> {
  assertTenantScoped: (actor: Actor, tenantId?: string) => void;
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
  persistAiGenerationPolicyPreflightToPostgres?: (input: {
    auditLog: AuditLogEntry[];
    snapshot: EnterpriseSnapshot;
  }) => Promise<EnterpriseSnapshot>;
}

function shouldUsePostgresAuthoritativeAiGenerationPolicyPreflight(): boolean {
  return isEnterpriseProductionRuntime() && shouldUsePostgresEnterpriseState();
}

function assertPostgresAiGenerationPolicyPreflightAuthority<
  Actor extends AiGenerationPolicyPreflightActor
>(input: {
  decisionSnapshot?: EnterpriseSnapshot;
  dependencies: AiGenerationPolicyPreflightDependencies<Actor>;
}): input is {
  decisionSnapshot: EnterpriseSnapshot;
  dependencies: AiGenerationPolicyPreflightDependencies<Actor> & {
    persistAiGenerationPolicyPreflightToPostgres: NonNullable<
      AiGenerationPolicyPreflightDependencies<Actor>["persistAiGenerationPolicyPreflightToPostgres"]
    >;
  };
} {
  if (!shouldUsePostgresAuthoritativeAiGenerationPolicyPreflight()) {
    return false;
  }

  if (!input.decisionSnapshot) {
    throw new EnterpriseRepositoryError(
      503,
      "PostgreSQL-authoritative AI generation policy preflight requires a PostgreSQL-backed decision snapshot."
    );
  }

  if (!input.dependencies.persistAiGenerationPolicyPreflightToPostgres) {
    throw new EnterpriseRepositoryError(
      503,
      "PostgreSQL-authoritative AI generation policy preflight requires a PostgreSQL persistence adapter."
    );
  }

  return true;
}

function blocksGeneration(flag: ResourceGovernanceFlag): boolean {
  return flag.severity === "critical" || blockBeforeGenerationFlagCodes.has(flag.code);
}

function isPolicyRuleInActorScope(
  rule: CompliancePolicyRule,
  actor: AiGenerationPolicyPreflightActor
): boolean {
  if (!rule.organizationUnitIds?.length) {
    return true;
  }

  return !!actor.organizationUnitId && rule.organizationUnitIds.includes(actor.organizationUnitId);
}

function matchingAiGenerationPolicyRules(
  snapshot: EnterpriseSnapshot | undefined,
  actor: AiGenerationPolicyPreflightActor
): CompliancePolicyRule[] {
  return (snapshot?.compliancePolicies ?? []).filter(
    (rule) =>
      rule.action === "resource.generate" &&
      isCompliancePolicyRuleEnforceable(rule) &&
      isPolicyRuleInActorScope(rule, actor)
  );
}

function mostRestrictivePolicyEffect(
  rules: CompliancePolicyRule[],
  fallback: PolicyRuleEffect
): PolicyRuleEffect {
  if (rules.some((rule) => rule.effect === "block")) {
    return "block";
  }

  if (rules.some((rule) => rule.effect === "require_approval")) {
    return "require_approval";
  }

  return rules.some((rule) => rule.effect === "allow") ? "allow" : fallback;
}

function preflightEffectForGovernance(
  governance: ResourceGovernanceMetadata,
  policyRules: CompliancePolicyRule[]
): PolicyRuleEffect {
  if (governance.flags.some(blocksGeneration)) {
    return "block";
  }

  if (governance.flags.some((flag) => flag.severity === "warning")) {
    return mostRestrictivePolicyEffect(policyRules, "require_approval");
  }

  return "allow";
}

function preflightRuleIds(
  governance: ResourceGovernanceMetadata,
  policyRules: CompliancePolicyRule[]
): string[] {
  const flagRuleIds = governance.flags.map((flag) => flag.code);

  if (!governance.flags.length) {
    return flagRuleIds;
  }

  return Array.from(new Set([...flagRuleIds, ...policyRules.map((rule) => rule.id)]));
}

function preflightReasons(
  governance: ResourceGovernanceMetadata,
  policyRules: CompliancePolicyRule[]
): string[] {
  const actionableFlags = governance.flags.filter(
    (flag) => flag.severity !== "info" || blockBeforeGenerationFlagCodes.has(flag.code)
  );
  const policyReasons = actionableFlags.length
    ? policyRules.map((rule) => `Tenant policy "${rule.name}" is active for AI generation preflight.`)
    : [];

  if (actionableFlags.length) {
    return [
      ...actionableFlags.map((flag) => flag.message),
      ...policyReasons
    ];
  }

  return ["AI generation preflight passed."];
}

function highestPolicySeverity(rules: CompliancePolicyRule[]): PolicySeverity {
  if (rules.some((rule) => rule.severity === "critical")) {
    return "critical";
  }

  if (rules.some((rule) => rule.severity === "warning")) {
    return "warning";
  }

  return "info";
}

function preflightViolationSeverity(input: {
  governance: ResourceGovernanceMetadata;
  policyRules: CompliancePolicyRule[];
}): PolicySeverity {
  if (input.governance.flags.some(blocksGeneration)) {
    return "critical";
  }

  return highestPolicySeverity(input.policyRules);
}

function createAiGenerationPolicyViolation(input: {
  decision: PolicyDecision;
  governance: ResourceGovernanceMetadata;
  policyRules: CompliancePolicyRule[];
}): PolicyViolation {
  return {
    id: `policy_violation_ai_preflight_${Date.now()}_${randomUUID().slice(0, 8)}`,
    tenantId: input.decision.tenantId,
    decisionId: input.decision.id,
    action: input.decision.action,
    severity: preflightViolationSeverity(input),
    status: "open",
    actorId: input.decision.actorId,
    actorName: input.decision.actorName,
    entityType: input.decision.entityType,
    entityId: input.decision.entityId,
    reasons: input.decision.reasons,
    createdAt: input.decision.createdAt
  };
}

function applyAiGenerationPolicyPreflightSnapshotPatch(input: {
  build: AiGenerationPolicyPreflightBuild;
  snapshot: EnterpriseSnapshot;
}): EnterpriseSnapshot {
  const violation =
    input.build.decision.effect === "block"
      ? createAiGenerationPolicyViolation(input.build)
      : undefined;

  return {
    ...input.snapshot,
    policyDecisions: [input.build.decision, ...input.snapshot.policyDecisions],
    policyViolations: violation
      ? [violation, ...input.snapshot.policyViolations]
      : input.snapshot.policyViolations
  };
}

function aiGenerationPolicyPreflightAuditMetadata(input: {
  build: AiGenerationPolicyPreflightBuild;
  resourceInput: ResourceInput;
}): AuditLogEntry["metadata"] {
  return {
    action: input.build.decision.action,
    effect: input.build.decision.effect,
    allowed: input.build.decision.allowed,
    entityType: input.build.decision.entityType,
    entityId: input.build.decision.entityId || null,
    inputFingerprint: input.build.governance.provenance.inputFingerprint,
    policyRuleIds: input.build.policyRules.map((rule) => rule.id).join(","),
    promptPolicyVersion: input.build.governance.provenance.promptPolicyVersion,
    resourceType: input.resourceInput.resourceType,
    ruleIds: input.build.decision.ruleIds.join(","),
    workflow: "ai.generation.preflight"
  };
}

export function buildAiGenerationPolicyPreflightDecision(
  input: ResourceInput,
  actor: AiGenerationPolicyPreflightActor,
  options: {
    snapshot?: EnterpriseSnapshot;
  } = {}
): AiGenerationPolicyPreflightBuild {
  const governance = evaluateGeneratedResourceGovernance(input);
  const policyRules = matchingAiGenerationPolicyRules(options.snapshot, actor);
  const effect = preflightEffectForGovernance(governance, policyRules);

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
      ruleIds: preflightRuleIds(governance, policyRules),
      reasons: preflightReasons(governance, policyRules),
      createdAt: governance.checkedAt
    },
    governance,
    policyRules
  };
}

export async function runAiGenerationPolicyPreflightWorkflow<
  Actor extends AiGenerationPolicyPreflightActor
>(input: {
  actor: Actor;
  dependencies: AiGenerationPolicyPreflightDependencies<Actor>;
  decisionSnapshot?: EnterpriseSnapshot;
  resourceInput: ResourceInput;
}): Promise<AiGenerationPolicyPreflightResult> {
  const resourceInput = validateAiGenerationPolicyPreflightResourceInput(input.resourceInput);
  const usePostgresAuthoritativePersistence =
    assertPostgresAiGenerationPolicyPreflightAuthority(input);
  let preflightBuild: AiGenerationPolicyPreflightBuild | undefined;

  if (input.decisionSnapshot) {
    input.dependencies.assertTenantScoped(input.actor, input.decisionSnapshot.tenant.id);
  }

  if (usePostgresAuthoritativePersistence) {
    const build = buildAiGenerationPolicyPreflightDecision(
      resourceInput,
      input.actor,
      {
        snapshot: input.decisionSnapshot
      }
    );
    const snapshot = applyAiGenerationPolicyPreflightSnapshotPatch({
      build,
      snapshot: input.decisionSnapshot
    });
    const auditLog = [
      input.dependencies.createAuditLogEntry(
        input.actor,
        "policy.decision.recorded",
        "policy",
        build.decision.id,
        aiGenerationPolicyPreflightAuditMetadata({
          build,
          resourceInput
        })
      )
    ];
    const persistedSnapshot = await input.dependencies.persistAiGenerationPolicyPreflightToPostgres({
      auditLog,
      snapshot
    });
    input.dependencies.assertTenantScoped(input.actor, persistedSnapshot.tenant.id);

    return {
      decision: build.decision,
      governance: build.governance,
      snapshot: persistedSnapshot
    };
  }

  const state = await input.dependencies.updateState((currentState) => {
    input.dependencies.assertTenantScoped(input.actor, currentState.snapshot.tenant.id);
    const build = buildAiGenerationPolicyPreflightDecision(
      resourceInput,
      input.actor,
      {
        snapshot: input.decisionSnapshot ?? currentState.snapshot
      }
    );
    preflightBuild = build;

    return {
      ...currentState,
      snapshot: applyAiGenerationPolicyPreflightSnapshotPatch({
        build,
        snapshot: currentState.snapshot
      }),
      auditLog: [
        input.dependencies.createAuditLogEntry(
          input.actor,
          "policy.decision.recorded",
          "policy",
          build.decision.id,
          aiGenerationPolicyPreflightAuditMetadata({
            build,
            resourceInput
          })
        ),
        ...currentState.auditLog
      ]
    };
  });

  if (!preflightBuild) {
    throw new Error("AI generation policy preflight did not produce a decision.");
  }

  return {
    decision: preflightBuild.decision,
    governance: preflightBuild.governance,
    snapshot: state.snapshot
  };
}
