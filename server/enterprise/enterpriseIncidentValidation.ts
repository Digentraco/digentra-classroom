import { z } from "zod";
import type {
  CreateEnterpriseIncidentInput,
  UpdateEnterpriseIncidentInput
} from "../../src/features/enterprise/types";
import { EnterpriseRepositoryError } from "./enterpriseErrors";

const incidentObject = <Shape extends z.ZodRawShape>(shape: Shape) => z.object(shape).strict();

const safeIncidentIdentifierSchema = z
  .string()
  .trim()
  .min(1)
  .max(160)
  .regex(/^[A-Za-z0-9_.:-]+$/, "Incident identifiers must be stable safe identifiers.");

const safeIncidentTextSchema = z
  .string()
  .trim()
  .regex(/^[^\u0000-\u001F\u007F]*$/, "Incident text cannot contain unsafe control characters.");

const incidentTitleSchema = safeIncidentTextSchema.min(1).max(180);
const incidentDescriptionSchema = safeIncidentTextSchema.min(1).max(2_000);
const optionalIncidentTextSchema = safeIncidentTextSchema.max(1_000).optional().or(z.literal(""));
const optionalIncidentNoteSchema = safeIncidentTextSchema.max(800).optional().or(z.literal(""));

const enterpriseRoleSchema = z.enum([
  "owner",
  "school_admin",
  "curriculum_lead",
  "teacher",
  "student",
  "reviewer"
]);

const incidentCategorySchema = z.enum([
  "availability",
  "security",
  "identity",
  "data_governance",
  "ai_safety",
  "content_delivery",
  "lms_sync",
  "policy",
  "billing"
]);

const incidentSeveritySchema = z.enum(["sev1", "sev2", "sev3", "sev4"]);
const incidentStatusSchema = z.enum([
  "open",
  "triaging",
  "mitigating",
  "resolved",
  "postmortem_required"
]);
const incidentRunbookStepStatusSchema = z.enum([
  "pending",
  "in_progress",
  "completed",
  "blocked"
]);

const createEnterpriseIncidentBoundarySchema = incidentObject({
  title: incidentTitleSchema,
  description: incidentDescriptionSchema,
  category: incidentCategorySchema,
  severity: incidentSeveritySchema,
  impact: optionalIncidentTextSchema,
  ownerRole: enterpriseRoleSchema.optional(),
  ownerUserId: safeIncidentIdentifierSchema.optional(),
  sourceEntityType: safeIncidentIdentifierSchema.optional(),
  sourceEntityId: safeIncidentIdentifierSchema.optional(),
  createWorkOrder: z.boolean().optional(),
  note: optionalIncidentNoteSchema
});

const updateEnterpriseIncidentBoundarySchema = incidentObject({
  id: safeIncidentIdentifierSchema,
  status: incidentStatusSchema.optional(),
  severity: incidentSeveritySchema.optional(),
  ownerUserId: safeIncidentIdentifierSchema.optional(),
  ownerName: safeIncidentTextSchema.max(160).optional().or(z.literal("")),
  runbookStepId: safeIncidentIdentifierSchema.optional(),
  runbookStepStatus: incidentRunbookStepStatusSchema.optional(),
  evidence: optionalIncidentTextSchema,
  note: optionalIncidentNoteSchema
}).superRefine((input, context) => {
  const hasRunbookStepId = Boolean(input.runbookStepId);
  const hasRunbookStepStatus = Boolean(input.runbookStepStatus);

  if (hasRunbookStepId !== hasRunbookStepStatus) {
    context.addIssue({
      code: "custom",
      message: "Enterprise incident runbook updates require both step id and status.",
      path: hasRunbookStepId ? ["runbookStepStatus"] : ["runbookStepId"]
    });
  }

  const hasIncidentChange = Boolean(
    input.status ||
      input.severity ||
      input.ownerUserId ||
      input.ownerName?.trim() ||
      (hasRunbookStepId && hasRunbookStepStatus)
  );

  if (!hasIncidentChange) {
    context.addIssue({
      code: "custom",
      message: "Enterprise incident updates require at least one incident change.",
      path: ["id"]
    });
  }
});

function parseIncidentInput<Output>(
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

export function validateCreateEnterpriseIncidentInput(
  value: unknown
): CreateEnterpriseIncidentInput {
  return parseIncidentInput(
    createEnterpriseIncidentBoundarySchema,
    value,
    "Enterprise incident creation input is invalid"
  );
}

export function validateUpdateEnterpriseIncidentInput(
  value: unknown
): UpdateEnterpriseIncidentInput {
  return parseIncidentInput(
    updateEnterpriseIncidentBoundarySchema,
    value,
    "Enterprise incident update input is invalid"
  );
}
