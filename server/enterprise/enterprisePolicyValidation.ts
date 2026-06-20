import { z } from "zod";
import type {
  HardenEnterprisePolicyReadinessInput,
  PolicyAction,
  PolicyDecision,
  UpdateCompliancePolicyRuleInput,
  UpdatePolicyViolationStatusInput
} from "../../src/features/enterprise/types";
import { EnterpriseRepositoryError } from "./enterpriseErrors";
import type {
  PolicyContext,
  PolicyDecisionActor
} from "./enterprisePolicyDecision";

const policyObject = <Shape extends z.ZodRawShape>(shape: Shape) => z.object(shape).strict();

const safePolicyIdentifierSchema = z
  .string()
  .trim()
  .min(1)
  .max(160)
  .regex(/^[A-Za-z0-9_.:-]+$/, "Policy identifiers must be stable safe identifiers.");

const safePolicyTextSchema = z
  .string()
  .trim()
  .regex(/^[^\u0000-\u001F\u007F]*$/, "Policy text cannot contain unsafe control characters.");

const optionalPolicyNoteSchema = safePolicyTextSchema.max(800).optional().or(z.literal(""));

const enterpriseRoleSchema = z.enum([
  "owner",
  "school_admin",
  "curriculum_lead",
  "teacher",
  "student",
  "reviewer"
]);

const policyActionSchema = z.enum([
  "resource.generate",
  "resource.share",
  "assignment.create",
  "assignment.deliver",
  "template.publish",
  "student.access",
  "source.import"
]);

const policyEffectSchema = z.enum(["allow", "require_approval", "block"]);

const policyEntityTypeSchema = z.enum([
  "workspace",
  "approval",
  "assignment",
  "teacher",
  "classroom",
  "student",
  "roster_import",
  "roster_sync",
  "notification",
  "review_task",
  "ai_safety_evaluation",
  "template",
  "curriculum_standard",
  "organization_unit",
  "invitation",
  "data_export",
  "retention_run",
  "data_subject_request",
  "report_export",
  "implementation_step",
  "launch_work_order",
  "branding",
  "export_policy",
  "billing",
  "plan_limit",
  "policy",
  "policy_violation",
  "tenant_health",
  "success_plan",
  "role",
  "session",
  "sso_claim_mapping",
  "idp_directory_sync_job",
  "idp_directory_event",
  "idp_directory_sync",
  "enterprise_incident",
  "service_health",
  "support_case",
  "accessibility_artifact",
  "enterprise",
  "resource",
  "source"
]);

const policyDecisionActorBoundarySchema = z
  .object({
    id: safePolicyIdentifierSchema,
    tenantId: safePolicyIdentifierSchema,
    name: safePolicyTextSchema.min(1).max(160),
    roles: z.array(enterpriseRoleSchema).min(1).max(6),
    requestId: safePolicyIdentifierSchema.optional()
  })
  .passthrough()
  .superRefine((actor, context) => {
    if (new Set(actor.roles).size !== actor.roles.length) {
      context.addIssue({
        code: "custom",
        path: ["roles"],
        message: "Policy decision actor roles must be unique."
      });
    }
  });

const policyContextBoundarySchema = policyObject({
  entityType: policyEntityTypeSchema,
  entityId: safePolicyIdentifierSchema.optional(),
  organizationUnitId: safePolicyIdentifierSchema.optional(),
  classroomId: safePolicyIdentifierSchema.optional(),
  resourceId: safePolicyIdentifierSchema.optional(),
  resourceSafetyStatus: z.enum(["cleared", "needs_review", "blocked"]).optional(),
  resourceSafetyRiskLevel: z.enum(["low", "medium", "high"]).optional(),
  approvalStatus: z.enum(["pending", "approved", "changes_requested", "rejected"]).optional(),
  hasResource: z.boolean().optional()
});

const policyDecisionBoundarySchema = policyObject({
  id: safePolicyIdentifierSchema,
  tenantId: safePolicyIdentifierSchema,
  requestId: safePolicyIdentifierSchema.optional(),
  action: policyActionSchema,
  effect: policyEffectSchema,
  allowed: z.boolean(),
  requiresApproval: z.boolean(),
  actorId: safePolicyIdentifierSchema,
  actorName: safePolicyTextSchema.min(1).max(160),
  entityType: policyEntityTypeSchema,
  entityId: safePolicyIdentifierSchema.optional(),
  ruleIds: z.array(safePolicyIdentifierSchema).max(100),
  reasons: z.array(safePolicyTextSchema.min(1).max(1000)).min(1).max(20),
  createdAt: z
    .string()
    .datetime({ offset: true })
    .refine((value) => Number.isFinite(Date.parse(value)), "Policy decision timestamp must be valid ISO.")
}).superRefine((decision, context) => {
  if (decision.allowed !== (decision.effect === "allow")) {
    context.addIssue({
      code: "custom",
      path: ["allowed"],
      message: "Policy decision allowed authority must match its effect."
    });
  }

  if (decision.requiresApproval !== (decision.effect === "require_approval")) {
    context.addIssue({
      code: "custom",
      path: ["requiresApproval"],
      message: "Policy decision approval authority must match its effect."
    });
  }
});

const optionalPolicyIsoTimestampSchema = z
  .string()
  .trim()
  .max(80)
  .refine(
    (value) => value === "" || z.string().datetime().safeParse(value).success,
    "Policy timestamp must be a valid ISO datetime."
  )
  .optional();

const updatePolicyViolationStatusBoundarySchema = policyObject({
  status: z.enum(["acknowledged", "resolved"]),
  resolutionNote: optionalPolicyNoteSchema
});

const updateCompliancePolicyRuleBoundarySchema = policyObject({
  id: safePolicyIdentifierSchema,
  status: z.enum(["enabled", "disabled"]),
  effect: z.enum(["allow", "require_approval", "block"]),
  severity: z.enum(["info", "warning", "critical"]),
  organizationUnitIds: z.array(safePolicyIdentifierSchema).max(100).optional(),
  approvalStatus: z.enum(["draft", "pending_approval", "approved", "rejected"]).optional(),
  effectiveAt: optionalPolicyIsoTimestampSchema,
  changeSummary: optionalPolicyNoteSchema,
  rollbackVersion: z.number().int().min(1).max(1_000_000).optional()
});

const hardenEnterprisePolicyReadinessBoundarySchema = policyObject({
  note: optionalPolicyNoteSchema
});

function parsePolicyInput<Output>(
  schema: z.ZodType<Output>,
  value: unknown,
  errorPrefix: string
): Output {
  const result = schema.safeParse(value);

  if (!result.success) {
    throw new EnterpriseRepositoryError(
      400,
      `${errorPrefix}: ${result.error.issues.map((issue) => issue.message).join("; ")}`
    );
  }

  return result.data;
}

export function validatePolicyViolationId(value: unknown): string {
  return parsePolicyInput(
    safePolicyIdentifierSchema,
    value,
    "Enterprise policy violation identifier is invalid"
  );
}

export function validatePolicyDecisionActor(value: unknown): PolicyDecisionActor {
  return parsePolicyInput(
    policyDecisionActorBoundarySchema,
    value,
    "Enterprise policy decision actor is invalid"
  );
}

export function validatePolicyAction(value: unknown): PolicyAction {
  return parsePolicyInput(
    policyActionSchema,
    value,
    "Enterprise policy action is invalid"
  );
}

export function validatePolicyContext(value: unknown): PolicyContext {
  return parsePolicyInput(
    policyContextBoundarySchema,
    value,
    "Enterprise policy context is invalid"
  );
}

export function validatePolicyDecision(value: unknown): PolicyDecision {
  return parsePolicyInput(
    policyDecisionBoundarySchema,
    value,
    "Enterprise policy decision is invalid"
  );
}

export function validateUpdatePolicyViolationStatusInput(
  value: unknown
): UpdatePolicyViolationStatusInput {
  return parsePolicyInput(
    updatePolicyViolationStatusBoundarySchema,
    value,
    "Enterprise policy violation status input is invalid"
  );
}

export function validateUpdateCompliancePolicyRuleInput(
  value: unknown
): UpdateCompliancePolicyRuleInput {
  return parsePolicyInput(
    updateCompliancePolicyRuleBoundarySchema,
    value,
    "Enterprise compliance policy rule input is invalid"
  );
}

export function validateHardenEnterprisePolicyReadinessInput(
  value: unknown
): HardenEnterprisePolicyReadinessInput {
  return parsePolicyInput(
    hardenEnterprisePolicyReadinessBoundarySchema,
    value,
    "Enterprise policy readiness hardening input is invalid"
  );
}
