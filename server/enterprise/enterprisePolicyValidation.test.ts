import { describe, expect, it } from "vitest";
import {
  validateHardenEnterprisePolicyReadinessInput,
  validatePolicyAction,
  validatePolicyContext,
  validatePolicyDecision,
  validatePolicyDecisionActor,
  validatePolicyViolationId,
  validateUpdateCompliancePolicyRuleInput,
  validateUpdatePolicyViolationStatusInput
} from "./enterprisePolicyValidation";

describe("enterprise policy validation", () => {
  it("accepts canonical policy actor, action, context, and decision inputs", () => {
    expect(
      validatePolicyDecisionActor({
        id: " actor_unit ",
        name: " Policy Owner ",
        requestId: " request_unit ",
        roles: ["owner", "school_admin"],
        tenantId: " tenant_unit "
      })
    ).toEqual({
      id: "actor_unit",
      name: "Policy Owner",
      requestId: "request_unit",
      roles: ["owner", "school_admin"],
      tenantId: "tenant_unit"
    });

    expect(validatePolicyAction("assignment.deliver")).toBe("assignment.deliver");

    expect(
      validatePolicyContext({
        approvalStatus: "approved",
        entityId: " assignment_unit ",
        entityType: "assignment",
        hasResource: true,
        organizationUnitId: " school_unit ",
        resourceSafetyRiskLevel: "low",
        resourceSafetyStatus: "cleared"
      })
    ).toEqual({
      approvalStatus: "approved",
      entityId: "assignment_unit",
      entityType: "assignment",
      hasResource: true,
      organizationUnitId: "school_unit",
      resourceSafetyRiskLevel: "low",
      resourceSafetyStatus: "cleared"
    });

    expect(
      validatePolicyDecision({
        action: "assignment.deliver",
        actorId: " actor_unit ",
        actorName: " Policy Owner ",
        allowed: false,
        createdAt: "2026-06-20T12:00:00.000Z",
        effect: "block",
        entityId: " assignment_unit ",
        entityType: "assignment",
        id: " decision_unit ",
        reasons: [" Assignment delivery is blocked by policy. "],
        requestId: " request_unit ",
        requiresApproval: false,
        ruleIds: [" policy_unit "],
        tenantId: " tenant_unit "
      })
    ).toEqual({
      action: "assignment.deliver",
      actorId: "actor_unit",
      actorName: "Policy Owner",
      allowed: false,
      createdAt: "2026-06-20T12:00:00.000Z",
      effect: "block",
      entityId: "assignment_unit",
      entityType: "assignment",
      id: "decision_unit",
      reasons: ["Assignment delivery is blocked by policy."],
      requestId: "request_unit",
      requiresApproval: false,
      ruleIds: ["policy_unit"],
      tenantId: "tenant_unit"
    });
  });

  it("accepts canonical policy violation, compliance rule, and readiness payloads", () => {
    expect(validatePolicyViolationId(" violation_unit ")).toBe("violation_unit");

    expect(
      validateUpdatePolicyViolationStatusInput({
        resolutionNote: " Reviewed and remediated. ",
        status: "resolved"
      })
    ).toEqual({
      resolutionNote: "Reviewed and remediated.",
      status: "resolved"
    });

    expect(
      validateUpdateCompliancePolicyRuleInput({
        approvalStatus: "approved",
        changeSummary: " Narrowed to pilot schools. ",
        effect: "require_approval",
        effectiveAt: " 2026-06-20T12:00:00.000Z ",
        id: " policy_unit ",
        organizationUnitIds: [" school_a ", " school_b "],
        rollbackVersion: 2,
        severity: "warning",
        status: "enabled"
      })
    ).toEqual({
      approvalStatus: "approved",
      changeSummary: "Narrowed to pilot schools.",
      effect: "require_approval",
      effectiveAt: "2026-06-20T12:00:00.000Z",
      id: "policy_unit",
      organizationUnitIds: ["school_a", "school_b"],
      rollbackVersion: 2,
      severity: "warning",
      status: "enabled"
    });

    expect(
      validateHardenEnterprisePolicyReadinessInput({
        note: " Complete policy readiness review. "
      })
    ).toEqual({
      note: "Complete policy readiness review."
    });
  });

  it("rejects malformed policy actor, action, context, and decision inputs before policy work", () => {
    const malformedAttempts: readonly (readonly [() => unknown, string])[] = [
      [
        () =>
          validatePolicyDecisionActor({
            id: "actor_unit",
            name: "Policy Owner",
            role: "owner",
            roles: ["owner"],
            tenantId: "tenant_unit"
          }),
        "Enterprise policy decision actor is invalid"
      ],
      [
        () =>
          validatePolicyDecisionActor({
            id: "actor/unit",
            name: "Policy Owner",
            roles: ["owner"],
            tenantId: "tenant_unit"
          }),
        "Enterprise policy decision actor is invalid"
      ],
      [
        () =>
          validatePolicyDecisionActor({
            id: "actor_unit",
            name: "Bad\u0000Owner",
            roles: ["owner"],
            tenantId: "tenant_unit"
          }),
        "Enterprise policy decision actor is invalid"
      ],
      [
        () =>
          validatePolicyDecisionActor({
            id: "actor_unit",
            name: "Policy Owner",
            roles: ["teacher", "teacher"],
            tenantId: "tenant_unit"
          }),
        "Enterprise policy decision actor is invalid"
      ],
      [() => validatePolicyAction("resource.delete"), "Enterprise policy action is invalid"],
      [
        () =>
          validatePolicyContext({
            entityType: "assignment",
            tenantId: "tenant_spoof"
          }),
        "Enterprise policy context is invalid"
      ],
      [
        () =>
          validatePolicyDecision({
            action: "assignment.deliver",
            actorId: "actor_unit",
            actorName: "Policy Owner",
            allowed: true,
            createdAt: "2026-06-20T12:00:00.000Z",
            effect: "block",
            entityType: "assignment",
            id: "decision_unit",
            reasons: ["Blocked by policy."],
            requiresApproval: false,
            ruleIds: ["policy_unit"],
            tenantId: "tenant_unit"
          }),
        "Enterprise policy decision is invalid"
      ],
      [
        () =>
          validatePolicyDecision({
            action: "assignment.deliver",
            actorId: "actor_unit",
            actorName: "Policy Owner",
            allowed: false,
            createdAt: "not-a-date",
            effect: "block",
            entityType: "assignment",
            id: "decision_unit",
            reasons: ["Blocked by policy."],
            requiresApproval: false,
            ruleIds: ["policy_unit"],
            tenantId: "tenant_unit"
          }),
        "Enterprise policy decision is invalid"
      ]
    ];

    for (const [attempt, message] of malformedAttempts) {
      expect(attempt).toThrow(message);
    }
  });

  it("rejects malformed policy status, compliance rule, and readiness payloads", () => {
    const malformedAttempts: readonly (readonly [() => unknown, string])[] = [
      [
        () => validatePolicyViolationId("violation/unit"),
        "Enterprise policy violation identifier is invalid"
      ],
      [
        () =>
          validateUpdatePolicyViolationStatusInput({
            resolutionNote: "Bad\u0007note",
            status: "resolved"
          }),
        "Enterprise policy violation status input is invalid"
      ],
      [
        () =>
          validateUpdatePolicyViolationStatusInput({
            status: "open"
          }),
        "Enterprise policy violation status input is invalid"
      ],
      [
        () =>
          validateUpdateCompliancePolicyRuleInput({
            effect: "block",
            id: "policy_unit",
            severity: "critical",
            status: "enabled",
            tenantId: "tenant_spoof"
          }),
        "Enterprise compliance policy rule input is invalid"
      ],
      [
        () =>
          validateUpdateCompliancePolicyRuleInput({
            effect: "delete",
            id: "policy_unit",
            severity: "critical",
            status: "enabled"
          }),
        "Enterprise compliance policy rule input is invalid"
      ],
      [
        () =>
          validateUpdateCompliancePolicyRuleInput({
            effect: "block",
            effectiveAt: "not-a-date",
            id: "policy_unit",
            severity: "critical",
            status: "enabled"
          }),
        "Enterprise compliance policy rule input is invalid"
      ],
      [
        () =>
          validateUpdateCompliancePolicyRuleInput({
            effect: "block",
            id: "policy_unit",
            organizationUnitIds: Array.from({ length: 101 }, (_, index) => `school_${index}`),
            severity: "critical",
            status: "enabled"
          }),
        "Enterprise compliance policy rule input is invalid"
      ],
      [
        () =>
          validateUpdateCompliancePolicyRuleInput({
            effect: "block",
            id: "policy_unit",
            rollbackVersion: 0,
            severity: "critical",
            status: "enabled"
          }),
        "Enterprise compliance policy rule input is invalid"
      ],
      [
        () =>
          validateHardenEnterprisePolicyReadinessInput({
            note: "Bad\u0000note"
          }),
        "Enterprise policy readiness hardening input is invalid"
      ]
    ];

    for (const [attempt, message] of malformedAttempts) {
      expect(attempt).toThrow(message);
    }
  });
});
