import { z } from "zod";
import type {
  CreateTemplateVersionInput,
  PublishTemplateInput,
  RollbackTemplateVersionInput,
  TemplateAssignmentPipelineInput,
  UpdateTemplateGovernanceInput,
  UseTemplateInput
} from "../../src/features/enterprise/types";
import { EnterpriseRepositoryError } from "./enterpriseErrors";

const templateObject = <Shape extends z.ZodRawShape>(shape: Shape) =>
  z.object(shape).strict();

const templateIdSchema = z
  .string()
  .trim()
  .min(1)
  .max(160)
  .regex(/^[A-Za-z0-9_.:-]+$/, "Template identifiers must be stable safe identifiers.");

const templateTextSchema = z
  .string()
  .trim()
  .regex(
    /^[^\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]+$/,
    "Template workflow text cannot contain unsafe control characters."
  );

const templateVisibilitySchema = z.enum(["private", "school", "district"]);
const templateLifecycleStatusSchema = z.enum(["published", "needs_review", "archived"]);
const templateGovernanceStatusSchema = z.enum(["school_safe", "needs_review", "blocked"]);
const templateUseContextSchema = z.enum(["preview", "resource_creation", "assignment", "export"]);

const templateTagSchema = templateTextSchema.min(1).max(60);

const publishTemplateBoundarySchema = templateObject({
  approvalId: templateIdSchema,
  title: templateTextSchema.min(1).max(120),
  gradeBand: templateTextSchema.min(1).max(80),
  visibility: templateVisibilitySchema,
  organizationUnitId: templateIdSchema.optional()
});

const useTemplateBoundarySchema = templateObject({
  id: templateIdSchema,
  useContext: templateUseContextSchema
});

const updateTemplateGovernanceBoundarySchema = templateObject({
  id: templateIdSchema,
  visibility: templateVisibilitySchema.optional(),
  lifecycleStatus: templateLifecycleStatusSchema.optional(),
  governanceStatus: templateGovernanceStatusSchema.optional(),
  organizationUnitId: templateIdSchema.optional(),
  governanceNote: templateTextSchema.max(500).optional().or(z.literal("")),
  tags: z.array(templateTagSchema).max(24).optional(),
  reviewDueAt: z.string().trim().datetime().optional()
}).superRefine((input, context) => {
  const hasGovernanceChange =
    input.visibility !== undefined ||
    input.lifecycleStatus !== undefined ||
    input.governanceStatus !== undefined ||
    input.organizationUnitId !== undefined ||
    Boolean(input.governanceNote?.trim()) ||
    Boolean(input.tags?.length) ||
    input.reviewDueAt !== undefined;

  if (!hasGovernanceChange) {
    context.addIssue({
      code: "custom",
      message: "Template governance updates require at least one governance change."
    });
  }
});

const createTemplateVersionBoundarySchema = templateObject({
  id: templateIdSchema,
  title: templateTextSchema.min(1).max(120).optional(),
  governanceNote: templateTextSchema.max(500).optional().or(z.literal("")),
  tags: z.array(templateTagSchema).max(24).optional(),
  reviewDueAt: z.string().trim().datetime().optional(),
  changeSummary: templateTextSchema.min(1).max(500)
});

const rollbackTemplateVersionBoundarySchema = templateObject({
  id: templateIdSchema,
  versionId: templateIdSchema,
  rollbackNote: templateTextSchema.max(500).optional().or(z.literal(""))
});

const templateAssignmentPipelineBoundarySchema = templateObject({
  templateId: templateIdSchema,
  classroomId: templateIdSchema,
  dueAt: z.string().trim().datetime(),
  title: templateTextSchema.min(1).max(120).optional(),
  attachRubric: z.boolean(),
  publishImmediately: z.boolean().optional(),
  syncToLms: z.boolean().optional(),
  lmsIntegrationId: templateIdSchema.optional()
}).superRefine((input, context) => {
  if (input.lmsIntegrationId && input.syncToLms !== true) {
    context.addIssue({
      code: "custom",
      message: "lmsIntegrationId requires syncToLms to be true.",
      path: ["lmsIntegrationId"]
    });
  }
});

function parseTemplateInput<Output>(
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

export function validatePublishTemplateInput(value: unknown): PublishTemplateInput {
  return parseTemplateInput(
    publishTemplateBoundarySchema,
    value,
    "Enterprise template publication input is invalid"
  );
}

export function validateUseTemplateInput(value: unknown): UseTemplateInput {
  return parseTemplateInput(
    useTemplateBoundarySchema,
    value,
    "Enterprise template usage input is invalid"
  );
}

export function validateUpdateTemplateGovernanceInput(
  value: unknown
): UpdateTemplateGovernanceInput {
  return parseTemplateInput(
    updateTemplateGovernanceBoundarySchema,
    value,
    "Enterprise template governance input is invalid"
  );
}

export function validateCreateTemplateVersionInput(
  value: unknown
): CreateTemplateVersionInput {
  return parseTemplateInput(
    createTemplateVersionBoundarySchema,
    value,
    "Enterprise template version creation input is invalid"
  );
}

export function validateRollbackTemplateVersionInput(
  value: unknown
): RollbackTemplateVersionInput {
  return parseTemplateInput(
    rollbackTemplateVersionBoundarySchema,
    value,
    "Enterprise template rollback input is invalid"
  );
}

export function validateTemplateAssignmentPipelineInput(
  value: unknown
): TemplateAssignmentPipelineInput {
  return parseTemplateInput(
    templateAssignmentPipelineBoundarySchema,
    value,
    "Enterprise template assignment input is invalid"
  );
}

export function validateTemplateLineageTemplateId(value: unknown): string {
  return parseTemplateInput(
    templateIdSchema,
    value,
    "Enterprise template lineage input is invalid"
  );
}
