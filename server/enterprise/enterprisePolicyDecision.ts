import { randomUUID } from "crypto";
import type { GeneratedResource } from "../../src/features/resource-generation/types";
import type {
  ApprovalStatus,
  AuditAction,
  AuditLogEntry,
  CompliancePolicyRule,
  EnterpriseRole,
  EnterpriseSnapshot,
  PolicyAction,
  PolicyDecision,
  PolicyRuleEffect,
  PolicySeverity,
  PolicyViolation
} from "../../src/features/enterprise/types";
import { isCompliancePolicyRuleEnforceable } from "../../src/features/enterprise/enterpriseCompliancePolicyLifecycle";
import type { EnterpriseStateFile } from "./enterpriseStateTypes";

export interface PolicyDecisionActor {
  id: string;
  tenantId: string;
  name: string;
  roles: EnterpriseRole[];
  requestId?: string;
}

export interface PolicyContext {
  entityType: PolicyDecision["entityType"];
  entityId?: string;
  organizationUnitId?: string;
  classroomId?: string;
  resourceId?: string;
  resourceSafetyStatus?: NonNullable<GeneratedResource["governance"]>["status"];
  resourceSafetyRiskLevel?: NonNullable<GeneratedResource["governance"]>["riskLevel"];
  approvalStatus?: ApprovalStatus;
  hasResource?: boolean;
}

export interface PolicyDecisionWorkflowDependencies<
  Actor extends PolicyDecisionActor
> {
  createAuditLogEntry: (
    actor: Actor,
    action: AuditAction,
    entityType: AuditLogEntry["entityType"],
    entityId?: string,
    metadata?: AuditLogEntry["metadata"]
  ) => AuditLogEntry;
  loadState: () => Promise<EnterpriseStateFile>;
  updateState: (
    mutator: (state: EnterpriseStateFile) => EnterpriseStateFile
  ) => Promise<EnterpriseStateFile>;
}

interface PolicyEffectCandidate {
  effect: PolicyRuleEffect;
  rule?: CompliancePolicyRule;
  reason: string;
}

export function evaluatePolicyDecision(
  snapshot: EnterpriseSnapshot,
  actor: PolicyDecisionActor,
  action: PolicyAction,
  context: PolicyContext
): PolicyDecision {
  const rules = matchingPolicyRules(snapshot, action, context);
  const effects: PolicyEffectCandidate[] = [];
  const addEffect = (fallbackEffect: PolicyRuleEffect, reason: string) => {
    const rule = preferredPolicyRule(rules, fallbackEffect);
    effects.push({
      effect: rule?.effect ?? fallbackEffect,
      rule,
      reason
    });
  };

  if (action === "resource.share" && snapshot.securityPolicy.requireApprovalBeforeSharing) {
    addEffect(
      "require_approval",
      "Tenant policy requires curriculum approval before school-wide sharing."
    );
  }

  if (action === "source.import") {
    addEffect(
      "require_approval",
      "Imported source material must be owned, public domain, or used with permission."
    );
  }

  if (
    action === "student.access" &&
    actor.roles.includes("student") &&
    !snapshot.securityPolicy.allowStudentSelfAccess
  ) {
    addEffect("block", "Student self-access is disabled for this tenant.");
  }

  if (action === "assignment.create") {
    const organizationUnit = snapshot.organizationUnits.find(
      (unit) => unit.id === context.organizationUnitId
    );

    if (organizationUnit?.status === "archived") {
      addEffect(
        "block",
        `Assignments are blocked for archived organization unit ${organizationUnit.name}.`
      );
    }

    if (
      snapshot.securityPolicy.requireApprovalBeforeSharing &&
      context.approvalStatus !== "approved"
    ) {
      addEffect(
        "require_approval",
        "Tenant policy requires approved curriculum review before assigning resources to a classroom."
      );
    }

    if (context.resourceSafetyStatus === "blocked") {
      addEffect(
        "block",
        "AI safety evaluation blocked this resource for classroom assignment."
      );
    }

    if (
      context.resourceSafetyStatus === "needs_review" &&
      context.approvalStatus !== "approved"
    ) {
      addEffect(
        "require_approval",
        "AI safety evaluation requires curriculum review before assigning this resource."
      );
    }
  }

  if (action === "assignment.deliver") {
    const organizationUnit = snapshot.organizationUnits.find(
      (unit) => unit.id === context.organizationUnitId
    );

    if (organizationUnit?.status === "archived") {
      addEffect(
        "block",
        `Student delivery is blocked for archived organization unit ${organizationUnit.name}.`
      );
    }

    if (context.hasResource === false) {
      addEffect("block", "Assignment must include an attached resource before student delivery.");
    }

    if (
      snapshot.securityPolicy.requireApprovalBeforeSharing &&
      context.approvalStatus !== "approved"
    ) {
      addEffect(
        "block",
        "Tenant policy requires approved curriculum review before student delivery."
      );
    }

    if (context.resourceSafetyStatus === "blocked") {
      addEffect("block", "AI safety evaluation blocked this assignment from student delivery.");
    }

    if (
      context.resourceSafetyStatus === "needs_review" &&
      context.approvalStatus !== "approved"
    ) {
      addEffect(
        "block",
        "AI safety review must be approved before students can receive this assignment."
      );
    }

    if (!snapshot.securityPolicy.allowStudentSelfAccess) {
      addEffect("block", "Student self-access is disabled for this tenant.");
    }
  }

  if (action === "template.publish") {
    if (context.approvalStatus !== "approved") {
      addEffect("block", "Only approved resources can be published to the template library.");
    }

    if (context.hasResource === false) {
      addEffect("block", "Approval must include an attached resource before publishing.");
    }

    if (context.resourceSafetyStatus === "blocked") {
      addEffect("block", "AI safety evaluation blocked this resource from template publishing.");
    }

    if (
      context.resourceSafetyStatus === "needs_review" &&
      context.approvalStatus !== "approved"
    ) {
      addEffect(
        "block",
        "AI safety review must be approved before publishing this resource as a template."
      );
    }
  }

  const effect = mostRestrictiveEffect(effects);

  return {
    id: `policy_decision_${Date.now()}_${randomUUID().slice(0, 8)}`,
    tenantId: actor.tenantId,
    requestId: actor.requestId,
    action,
    effect,
    allowed: effect === "allow",
    requiresApproval: effect === "require_approval",
    actorId: actor.id,
    actorName: actor.name,
    entityType: context.entityType,
    entityId: context.entityId,
    ruleIds: Array.from(
      new Set(effects.map((candidate) => candidate.rule?.id).filter(Boolean) as string[])
    ),
    reasons: effects.length
      ? effects.map((candidate) => candidate.reason)
      : ["Policy check passed."],
    createdAt: new Date().toISOString()
  };
}

export function createPolicyViolation(
  decision: PolicyDecision,
  snapshot: EnterpriseSnapshot
): PolicyViolation {
  const policyRules = decision.ruleIds
    .map((ruleId) => snapshot.compliancePolicies.find((rule) => rule.id === ruleId))
    .filter(Boolean) as CompliancePolicyRule[];

  return {
    id: `policy_violation_${Date.now()}_${randomUUID().slice(0, 8)}`,
    tenantId: decision.tenantId,
    decisionId: decision.id,
    action: decision.action,
    severity: highestSeverity(policyRules),
    status: "open",
    actorId: decision.actorId,
    actorName: decision.actorName,
    entityType: decision.entityType,
    entityId: decision.entityId,
    reasons: decision.reasons,
    createdAt: decision.createdAt
  };
}

export async function recordEnterprisePolicyDecision<
  Actor extends PolicyDecisionActor
>(input: {
  actor: Actor;
  decision: PolicyDecision;
  dependencies: Pick<
    PolicyDecisionWorkflowDependencies<Actor>,
    "createAuditLogEntry" | "updateState"
  >;
}): Promise<void> {
  await input.dependencies.updateState((currentState) => {
    const violation =
      input.decision.effect === "block"
        ? createPolicyViolation(input.decision, currentState.snapshot)
        : undefined;

    return {
      ...currentState,
      snapshot: {
        ...currentState.snapshot,
        policyDecisions: [input.decision, ...currentState.snapshot.policyDecisions],
        policyViolations: violation
          ? [violation, ...currentState.snapshot.policyViolations]
          : currentState.snapshot.policyViolations
      },
      auditLog: [
        input.dependencies.createAuditLogEntry(
          input.actor,
          "policy.decision.recorded",
          "policy",
          input.decision.id,
          {
            action: input.decision.action,
            effect: input.decision.effect,
            allowed: input.decision.allowed,
            entityType: input.decision.entityType,
            entityId: input.decision.entityId || null,
            ruleIds: input.decision.ruleIds.join(",")
          }
        ),
        ...currentState.auditLog
      ]
    };
  });
}

export async function applyEnterprisePolicyDecision<
  Actor extends PolicyDecisionActor
>(input: {
  action: PolicyAction;
  actor: Actor;
  context: PolicyContext;
  dependencies: PolicyDecisionWorkflowDependencies<Actor>;
}): Promise<PolicyDecision> {
  const currentState = await input.dependencies.loadState();
  const decision = evaluatePolicyDecision(
    currentState.snapshot,
    input.actor,
    input.action,
    input.context
  );
  await recordEnterprisePolicyDecision({
    actor: input.actor,
    decision,
    dependencies: input.dependencies
  });
  return decision;
}

function isPolicyRuleInScope(rule: CompliancePolicyRule, context: PolicyContext): boolean {
  if (!rule.organizationUnitIds?.length) {
    return true;
  }

  return !!context.organizationUnitId && rule.organizationUnitIds.includes(context.organizationUnitId);
}

function matchingPolicyRules(
  snapshot: EnterpriseSnapshot,
  action: PolicyAction,
  context: PolicyContext
): CompliancePolicyRule[] {
  return snapshot.compliancePolicies.filter(
    (rule) =>
      rule.id !== "policy_assignment_archived_unit" &&
      rule.id !== "policy_student_access_toggle" &&
      rule.action === action &&
      isCompliancePolicyRuleEnforceable(rule) &&
      isPolicyRuleInScope(rule, context)
  );
}

function mostRestrictiveEffect(candidates: PolicyEffectCandidate[]): PolicyRuleEffect {
  if (candidates.some((candidate) => candidate.effect === "block")) {
    return "block";
  }

  if (candidates.some((candidate) => candidate.effect === "require_approval")) {
    return "require_approval";
  }

  return "allow";
}

function highestSeverity(rules: CompliancePolicyRule[]): PolicySeverity {
  if (rules.some((rule) => rule.severity === "critical")) {
    return "critical";
  }

  if (rules.some((rule) => rule.severity === "warning")) {
    return "warning";
  }

  return "info";
}

function preferredPolicyRule(
  rules: CompliancePolicyRule[],
  fallbackEffect: PolicyRuleEffect
): CompliancePolicyRule | undefined {
  return rules.find((rule) => rule.effect === fallbackEffect) ?? rules[0];
}
