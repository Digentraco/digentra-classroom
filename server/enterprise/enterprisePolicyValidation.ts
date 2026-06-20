import { z } from "zod";
import type {
  HardenEnterprisePolicyReadinessInput,
  UpdateCompliancePolicyRuleInput,
  UpdatePolicyViolationStatusInput
} from "../../src/features/enterprise/types";
import { EnterpriseRepositoryError } from "./enterpriseErrors";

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
