import { z } from "zod";
import type {
  ApprovalStatus,
  CreateApprovalRequestInput
} from "../../src/features/enterprise/types";
import {
  generatedResourceSchema,
  resourceInputSchema
} from "../schemas/generatedResourceSchema";
import { EnterpriseRepositoryError } from "./enterpriseErrors";

const approvalObject = <Shape extends z.ZodRawShape>(shape: Shape) =>
  z.object(shape).strict();

const approvalIdSchema = z
  .string()
  .trim()
  .min(1)
  .max(160)
  .regex(/^[A-Za-z0-9_.:-]+$/, "Approval identifiers must be stable safe identifiers.");

const approvalTextSchema = z
  .string()
  .trim()
  .regex(
    /^[^\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]+$/,
    "Approval workflow text cannot contain unsafe control characters."
  );

const approvalResourceTypeSchema = z.enum([
  "worksheet",
  "quiz",
  "flashcards",
  "vocabulary",
  "exit_ticket",
  "infographic"
]);

const approvalSubjectSchema = z.enum([
  "science",
  "social_studies",
  "history",
  "geography",
  "english_language_arts",
  "esl",
  "general"
]);

const approvalStatusSchema = z.enum([
  "pending",
  "approved",
  "changes_requested",
  "rejected"
]);

const approvalGeneratedResourceSchema = generatedResourceSchema.strict().extend({
  id: approvalIdSchema,
  title: approvalTextSchema.min(1).max(180),
  gradeLevel: approvalTextSchema.min(1).max(80),
  subject: approvalTextSchema.min(1).max(120),
  resourceType: approvalTextSchema.min(1).max(80),
  createdAt: z.string().trim().datetime(),
  input: resourceInputSchema
});

const createApprovalRequestBoundarySchema = approvalObject({
  requestType: z.enum(["resource", "template_version"]).default("resource"),
  title: approvalTextSchema.min(1).max(120),
  resourceType: approvalResourceTypeSchema,
  subject: approvalSubjectSchema,
  riskFlags: z.array(approvalTextSchema.min(1).max(120)).max(12).default([]),
  resource: approvalGeneratedResourceSchema,
  organizationUnitId: approvalIdSchema.optional(),
  reviewerNote: approvalTextSchema.max(500).optional().or(z.literal("")),
  templateId: approvalIdSchema.optional(),
  templateTitle: approvalTextSchema.min(1).max(120).optional(),
  templateVersion: z.number().int().min(1).max(100000).optional(),
  templateVersionId: approvalIdSchema.optional()
}).superRefine((input, context) => {
  if (input.requestType !== "template_version") {
    return;
  }

  if (!input.templateId) {
    context.addIssue({
      code: "custom",
      message: "templateId is required for template version approval requests.",
      path: ["templateId"]
    });
  }

  if (!input.templateVersion) {
    context.addIssue({
      code: "custom",
      message: "templateVersion is required for template version approval requests.",
      path: ["templateVersion"]
    });
  }

  if (!input.templateVersionId) {
    context.addIssue({
      code: "custom",
      message: "templateVersionId is required for template version approval requests.",
      path: ["templateVersionId"]
    });
  }
});

const updateApprovalStatusBoundarySchema = approvalObject({
  approvalId: approvalIdSchema,
  status: approvalStatusSchema
});

function parseApprovalInput<Output>(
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

export function validateCreateApprovalRequestInput(
  value: unknown
): CreateApprovalRequestInput {
  return parseApprovalInput(
    createApprovalRequestBoundarySchema,
    value,
    "Enterprise approval submission input is invalid"
  ) as CreateApprovalRequestInput;
}

export function validateUpdateApprovalStatusInput(value: unknown): {
  approvalId: string;
  status: ApprovalStatus;
} {
  return parseApprovalInput(
    updateApprovalStatusBoundarySchema,
    value,
    "Enterprise approval status input is invalid"
  );
}
