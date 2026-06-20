import { z } from "zod";
import type {
  CreateCurriculumStandardInput,
  CreateRiskRemediationPlanInput,
  UpdateAdminNotificationInput,
  UpdateCurriculumStandardInput,
  UpdateCustomerSuccessMilestoneInput,
  UpdateImplementationChecklistItemInput,
  UpdateRosterImportIssueInput
} from "../../src/features/enterprise/types";
import { EnterpriseRepositoryError } from "./enterpriseErrors";

const operationsObject = <Shape extends z.ZodRawShape>(shape: Shape) =>
  z.object(shape).strict();

export interface EnterpriseOperationsActorContext {
  id: string;
  name: string;
  tenantId: string;
}

const operationsIdSchema = z
  .string()
  .trim()
  .min(1)
  .max(160)
  .regex(/^[A-Za-z0-9_.:-]+$/, "Enterprise operations identifiers must be stable safe identifiers.");

const operationsTextSchema = z
  .string()
  .trim()
  .regex(
    /^[^\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]+$/,
    "Enterprise operations text cannot contain unsafe control characters."
  );

const curriculumSubjectSchema = z.enum([
  "science",
  "social_studies",
  "history",
  "geography",
  "english_language_arts",
  "esl",
  "general"
]);

const customerSuccessMilestoneStatusSchema = z.enum([
  "not_started",
  "in_progress",
  "completed",
  "blocked"
]);

const implementationStepStatusSchema = z.enum([
  "not_started",
  "in_progress",
  "blocked",
  "completed"
]);

const rosterImportIssueStatusSchema = z.enum(["resolved", "ignored"]);

const adminNotificationStatusSchema = z.enum(["read", "resolved"]);

const enterpriseOperationsActorBoundarySchema = z.object({
  id: operationsIdSchema,
  name: operationsTextSchema.min(1).max(160),
  tenantId: operationsIdSchema
}).passthrough();

const createCurriculumStandardBoundarySchema = operationsObject({
  code: operationsIdSchema.max(80),
  subject: curriculumSubjectSchema,
  gradeBand: operationsTextSchema.min(1).max(80),
  strand: operationsTextSchema.min(1).max(120).optional(),
  description: operationsTextSchema.min(1).max(1000)
});

const updateCurriculumStandardBoundarySchema = createCurriculumStandardBoundarySchema.extend({
  id: operationsIdSchema
});

const updateCustomerSuccessMilestoneBoundarySchema = operationsObject({
  id: operationsIdSchema,
  status: customerSuccessMilestoneStatusSchema,
  note: operationsTextSchema.max(500).optional().or(z.literal(""))
});

const updateImplementationChecklistItemBoundarySchema = operationsObject({
  id: operationsIdSchema,
  status: implementationStepStatusSchema,
  blockerNote: operationsTextSchema.max(500).optional().or(z.literal(""))
});

const updateRosterImportIssueBoundarySchema = operationsObject({
  id: operationsIdSchema,
  status: rosterImportIssueStatusSchema,
  resolutionNote: operationsTextSchema.max(500).optional().or(z.literal(""))
});

const updateAdminNotificationBoundarySchema = operationsObject({
  id: operationsIdSchema,
  status: adminNotificationStatusSchema
});

const createRiskRemediationPlanBoundarySchema = operationsObject({
  riskIds: z.array(operationsIdSchema).max(100).optional(),
  includeWatchItems: z.boolean().optional(),
  notifyOwners: z.boolean().optional(),
  note: operationsTextSchema.max(800).optional().or(z.literal(""))
}).superRefine((input, context) => {
  if (!input.riskIds?.length) {
    return;
  }

  if (new Set(input.riskIds).size !== input.riskIds.length) {
    context.addIssue({
      code: "custom",
      path: ["riskIds"],
      message: "Risk remediation riskIds must be unique."
    });
  }
});

function parseOperationsInput<Output>(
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

export function validateEnterpriseOperationsActor(
  value: unknown,
  errorPrefix = "Enterprise operations actor is invalid"
): EnterpriseOperationsActorContext {
  return parseOperationsInput(
    enterpriseOperationsActorBoundarySchema,
    value,
    errorPrefix
  );
}

export function validateCreateCurriculumStandardInput(
  value: unknown
): CreateCurriculumStandardInput {
  return parseOperationsInput(
    createCurriculumStandardBoundarySchema,
    value,
    "Enterprise curriculum standard input is invalid"
  );
}

export function validateUpdateCurriculumStandardInput(
  value: unknown
): UpdateCurriculumStandardInput {
  return parseOperationsInput(
    updateCurriculumStandardBoundarySchema,
    value,
    "Enterprise curriculum standard update input is invalid"
  );
}

export function validateUpdateCustomerSuccessMilestoneInput(
  value: unknown
): UpdateCustomerSuccessMilestoneInput {
  return parseOperationsInput(
    updateCustomerSuccessMilestoneBoundarySchema,
    value,
    "Enterprise customer success milestone input is invalid"
  );
}

export function validateUpdateImplementationChecklistItemInput(
  value: unknown
): UpdateImplementationChecklistItemInput {
  return parseOperationsInput(
    updateImplementationChecklistItemBoundarySchema,
    value,
    "Enterprise implementation checklist input is invalid"
  );
}

export function validateUpdateRosterImportIssueInput(
  value: unknown
): UpdateRosterImportIssueInput {
  return parseOperationsInput(
    updateRosterImportIssueBoundarySchema,
    value,
    "Enterprise roster import issue input is invalid"
  );
}

export function validateUpdateAdminNotificationInput(
  value: unknown
): UpdateAdminNotificationInput {
  return parseOperationsInput(
    updateAdminNotificationBoundarySchema,
    value,
    "Enterprise admin notification input is invalid"
  );
}

export function validateCreateRiskRemediationPlanInput(
  value: unknown
): CreateRiskRemediationPlanInput {
  return parseOperationsInput(
    createRiskRemediationPlanBoundarySchema,
    value,
    "Enterprise risk remediation plan input is invalid"
  );
}
