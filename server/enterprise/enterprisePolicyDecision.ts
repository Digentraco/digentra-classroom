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
import { EnterpriseRepositoryError } from "./enterpriseErrors";
import type { EnterpriseStateFile } from "./enterpriseStateTypes";
import {
  validatePolicyAction,
  validatePolicyContext,
  validatePolicyDecision,
  validatePolicyDecisionActor
} from "./enterprisePolicyValidation";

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

function canonicalPolicyDecisionActor(actor: PolicyDecisionActor): PolicyDecisionActor {
  const canonical: PolicyDecisionActor = {
    id: actor.id,
    name: actor.name,
    roles: actor.roles,
    tenantId: actor.tenantId
  };

  if (actor.requestId) {
    canonical.requestId = actor.requestId;
  }

  return canonical;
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
  const policyActor = validatePolicyDecisionActor(canonicalPolicyDecisionActor(actor));
  const policyAction = validatePolicyAction(action);
  const policyContext = validatePolicyContext(context);
  assertPolicyTenantAuthority({
    actorTenantId: policyActor.tenantId,
    decisionTenantId: snapshot.tenant.id,
    message: "Cross-tenant policy decision evaluation rejected."
  });
  const rules = matchingPolicyRules(snapshot, policyAction, policyContext);
  const effects: PolicyEffectCandidate[] = [];
  const addEffect = (fallbackEffect: PolicyRuleEffect, reason: string) => {
    const rule = preferredPolicyRule(rules, fallbackEffect);
    effects.push({
      effect: rule?.effect ?? fallbackEffect,
      rule,
      reason
    });
  };

  if (policyAction === "resource.share" && snapshot.securityPolicy.requireApprovalBeforeSharing) {
    addEffect(
      "require_approval",
      "Tenant policy requires curriculum approval before school-wide sharing."
    );
  }

  if (policyAction === "source.import") {
    addEffect(
      "require_approval",
      "Imported source material must be owned, public domain, or used with permission."
    );
  }

  if (
    policyAction === "student.access" &&
    policyActor.roles.includes("student") &&
    !snapshot.securityPolicy.allowStudentSelfAccess
  ) {
    addEffect("block", "Student self-access is disabled for this tenant.");
  }

  if (policyAction === "assignment.create") {
    const organizationUnit = snapshot.organizationUnits.find(
      (unit) => unit.id === policyContext.organizationUnitId
    );

    if (organizationUnit?.status === "archived") {
      addEffect(
        "block",
        `Assignments are blocked for archived organization unit ${organizationUnit.name}.`
      );
    }

    if (
      snapshot.securityPolicy.requireApprovalBeforeSharing &&
      policyContext.approvalStatus !== "approved"
    ) {
      addEffect(
        "require_approval",
        "Tenant policy requires approved curriculum review before assigning resources to a classroom."
      );
    }

    if (policyContext.resourceSafetyStatus === "blocked") {
      addEffect(
        "block",
        "AI safety evaluation blocked this resource for classroom assignment."
      );
    }

    if (
      policyContext.resourceSafetyStatus === "needs_review" &&
      policyContext.approvalStatus !== "approved"
    ) {
      addEffect(
        "require_approval",
        "AI safety evaluation requires curriculum review before assigning this resource."
      );
    }
  }

  if (policyAction === "assignment.deliver") {
    const organizationUnit = snapshot.organizationUnits.find(
      (unit) => unit.id === policyContext.organizationUnitId
    );

    if (organizationUnit?.status === "archived") {
      addEffect(
        "block",
        `Student delivery is blocked for archived organization unit ${organizationUnit.name}.`
      );
    }

    if (policyContext.hasResource === false) {
      addEffect("block", "Assignment must include an attached resource before student delivery.");
    }

    if (
      snapshot.securityPolicy.requireApprovalBeforeSharing &&
      policyContext.approvalStatus !== "approved"
    ) {
      addEffect(
        "block",
        "Tenant policy requires approved curriculum review before student delivery."
      );
    }

    if (policyContext.resourceSafetyStatus === "blocked") {
      addEffect("block", "AI safety evaluation blocked this assignment from student delivery.");
    }

    if (
      policyContext.resourceSafetyStatus === "needs_review" &&
      policyContext.approvalStatus !== "approved"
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

  if (policyAction === "template.publish") {
    if (policyContext.approvalStatus !== "approved") {
      addEffect("block", "Only approved resources can be published to the template library.");
    }

    if (policyContext.hasResource === false) {
      addEffect("block", "Approval must include an attached resource before publishing.");
    }

    if (policyContext.resourceSafetyStatus === "blocked") {
      addEffect("block", "AI safety evaluation blocked this resource from template publishing.");
    }

    if (
      policyContext.resourceSafetyStatus === "needs_review" &&
      policyContext.approvalStatus !== "approved"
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
    tenantId: policyActor.tenantId,
    requestId: policyActor.requestId,
    action: policyAction,
    effect,
    allowed: effect === "allow",
    requiresApproval: effect === "require_approval",
    actorId: policyActor.id,
    actorName: policyActor.name,
    entityType: policyContext.entityType,
    entityId: policyContext.entityId,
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
  const policyDecision = validatePolicyDecision(decision);
  assertPolicyTenantAuthority({
    actorTenantId: policyDecision.tenantId,
    decisionTenantId: snapshot.tenant.id,
    message: "Cross-tenant policy violation creation rejected."
  });
  const policyRules = policyDecision.ruleIds
    .map((ruleId) => snapshot.compliancePolicies.find((rule) => rule.id === ruleId))
    .filter(Boolean) as CompliancePolicyRule[];

  return {
    id: `policy_violation_${Date.now()}_${randomUUID().slice(0, 8)}`,
    tenantId: policyDecision.tenantId,
    decisionId: policyDecision.id,
    action: policyDecision.action,
    severity: highestSeverity(policyRules),
    status: "open",
    actorId: policyDecision.actorId,
    actorName: policyDecision.actorName,
    entityType: policyDecision.entityType,
    entityId: policyDecision.entityId,
    reasons: policyDecision.reasons,
    createdAt: policyDecision.createdAt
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
  const policyActor = validatePolicyDecisionActor(canonicalPolicyDecisionActor(input.actor));
  const policyDecision = validatePolicyDecision(input.decision);
  assertPolicyTenantAuthority({
    actorTenantId: policyActor.tenantId,
    decisionTenantId: policyDecision.tenantId,
    message: "Cross-tenant policy decision write rejected."
  });
  await input.dependencies.updateState((currentState) => {
    assertPolicyTenantAuthority({
      actorTenantId: policyActor.tenantId,
      decisionTenantId: currentState.snapshot.tenant.id,
      message: "Cross-tenant policy decision state rejected."
    });
    const violation =
      policyDecision.effect === "block"
        ? createPolicyViolation(policyDecision, currentState.snapshot)
        : undefined;

    return {
      ...currentState,
      snapshot: {
        ...currentState.snapshot,
        policyDecisions: [policyDecision, ...currentState.snapshot.policyDecisions],
        policyViolations: violation
          ? [violation, ...currentState.snapshot.policyViolations]
          : currentState.snapshot.policyViolations
      },
      auditLog: [
        input.dependencies.createAuditLogEntry(
          policyActor as Actor,
          "policy.decision.recorded",
          "policy",
          policyDecision.id,
          {
            action: policyDecision.action,
            effect: policyDecision.effect,
            allowed: policyDecision.allowed,
            entityType: policyDecision.entityType,
            entityId: policyDecision.entityId || null,
            ruleIds: policyDecision.ruleIds.join(",")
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
  const policyActor = validatePolicyDecisionActor(canonicalPolicyDecisionActor(input.actor));
  const policyAction = validatePolicyAction(input.action);
  const policyContext = validatePolicyContext(input.context);
  const currentState = await input.dependencies.loadState();
  assertPolicyTenantAuthority({
    actorTenantId: policyActor.tenantId,
    decisionTenantId: currentState.snapshot.tenant.id,
    message: "Cross-tenant policy decision state access rejected."
  });
  const decision = evaluatePolicyDecision(
    currentState.snapshot,
    policyActor,
    policyAction,
    policyContext
  );
  await recordEnterprisePolicyDecision({
    actor: policyActor as Actor,
    decision,
    dependencies: input.dependencies
  });
  return decision;
}

function assertPolicyTenantAuthority(input: {
  actorTenantId: string;
  decisionTenantId?: string;
  message: string;
}): void {
  if (input.decisionTenantId !== input.actorTenantId) {
    throw new EnterpriseRepositoryError(403, input.message);
  }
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
