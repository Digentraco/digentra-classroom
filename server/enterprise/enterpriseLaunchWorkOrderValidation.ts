import { z } from "zod";
import type {
  CreateLaunchApprovalWorkOrdersInput,
  CreatePolicyViolationWorkOrdersInput,
  DistrictLaunchUnitActionInput,
  ReviewLaunchWorkOrderSlaInput,
  RunLaunchSlaMonitorInput,
  UpdateLaunchWorkOrderInput
} from "../../src/features/enterprise/types";
import { EnterpriseRepositoryError } from "./enterpriseErrors";

const launchWorkOrderObject = <Shape extends z.ZodRawShape>(shape: Shape) =>
  z.object(shape).strict();

const safeLaunchWorkOrderIdSchema = z
  .string()
  .trim()
  .min(1)
  .max(160)
  .regex(
    /^[A-Za-z0-9_.:-]+$/,
    "Launch work-order identifiers must be stable safe identifiers."
  );

const safeLaunchWorkOrderTextSchema = z
  .string()
  .trim()
  .regex(
    /^[^\u0000-\u001F\u007F]*$/,
    "Launch work-order text cannot contain unsafe control characters."
  );

const optionalLaunchNoteSchema = safeLaunchWorkOrderTextSchema
  .max(600)
  .optional()
  .or(z.literal(""));

const isoTimestampSchema = z
  .string()
  .trim()
  .datetime({ offset: true })
  .refine((value) => Number.isFinite(Date.parse(value)), "Launch work-order timestamp must be valid ISO.");

function launchWorkOrderUpdateHasActionableChange(input: UpdateLaunchWorkOrderInput): boolean {
  return (
    input.status !== undefined ||
    input.priority !== undefined ||
    input.ownerUserId !== undefined ||
    input.dueAt !== undefined
  );
}

const districtLaunchUnitActionBoundarySchema = launchWorkOrderObject({
  organizationUnitId: safeLaunchWorkOrderIdSchema,
  action: z.enum([
    "activate_unit",
    "pause_unit",
    "create_capacity_plan",
    "open_review_triage"
  ]),
  note: optionalLaunchNoteSchema
});

const createLaunchApprovalWorkOrdersBoundarySchema = launchWorkOrderObject({
  note: optionalLaunchNoteSchema
});

const createPolicyViolationWorkOrdersBoundarySchema = launchWorkOrderObject({
  violationIds: z.array(safeLaunchWorkOrderIdSchema).max(200).optional(),
  note: optionalLaunchNoteSchema
});

const updateLaunchWorkOrderBoundarySchema = launchWorkOrderObject({
  id: safeLaunchWorkOrderIdSchema,
  status: z.enum(["open", "in_progress", "blocked", "completed"]).optional(),
  priority: z.enum(["normal", "high", "urgent"]).optional(),
  ownerUserId: safeLaunchWorkOrderIdSchema.optional(),
  ownerName: safeLaunchWorkOrderTextSchema.max(160).optional().or(z.literal("")),
  dueAt: isoTimestampSchema.optional(),
  note: optionalLaunchNoteSchema
}).superRefine((value, context) => {
  if (!launchWorkOrderUpdateHasActionableChange(value)) {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      message: "Launch work-order updates require status, priority, owner, or due date change.",
      path: ["status"]
    });
  }
});

const reviewLaunchWorkOrderSlaBoundarySchema = launchWorkOrderObject({
  dueSoonHours: z.number().int().min(1).max(168).optional(),
  escalateOverdueHours: z.number().int().min(1).max(720).optional(),
  note: safeLaunchWorkOrderTextSchema.max(500).optional().or(z.literal(""))
});

const runLaunchSlaMonitorBoundarySchema = launchWorkOrderObject({
  trigger: z.enum(["manual", "scheduled"]).optional(),
  note: safeLaunchWorkOrderTextSchema.max(500).optional().or(z.literal(""))
});

function parseLaunchWorkOrderInput<Output>(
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

export function validateDistrictLaunchUnitActionInput(
  value: unknown
): DistrictLaunchUnitActionInput {
  return parseLaunchWorkOrderInput(
    districtLaunchUnitActionBoundarySchema,
    value,
    "Enterprise district launch unit action input is invalid"
  );
}

export function validateCreateLaunchApprovalWorkOrdersInput(
  value: unknown
): CreateLaunchApprovalWorkOrdersInput {
  return parseLaunchWorkOrderInput(
    createLaunchApprovalWorkOrdersBoundarySchema,
    value,
    "Enterprise launch approval work-order input is invalid"
  );
}

export function validateCreatePolicyViolationWorkOrdersInput(
  value: unknown
): CreatePolicyViolationWorkOrdersInput {
  return parseLaunchWorkOrderInput(
    createPolicyViolationWorkOrdersBoundarySchema,
    value,
    "Enterprise policy violation work-order input is invalid"
  );
}

export function validateUpdateLaunchWorkOrderInput(
  value: unknown
): UpdateLaunchWorkOrderInput {
  return parseLaunchWorkOrderInput(
    updateLaunchWorkOrderBoundarySchema,
    value,
    "Enterprise launch work-order update input is invalid"
  );
}

export function validateReviewLaunchWorkOrderSlaInput(
  value: unknown
): ReviewLaunchWorkOrderSlaInput {
  return parseLaunchWorkOrderInput(
    reviewLaunchWorkOrderSlaBoundarySchema,
    value ?? {},
    "Enterprise launch work-order SLA review input is invalid"
  );
}

export function validateRunLaunchSlaMonitorInput(
  value: unknown
): RunLaunchSlaMonitorInput {
  return parseLaunchWorkOrderInput(
    runLaunchSlaMonitorBoundarySchema,
    value ?? {},
    "Enterprise launch SLA monitor input is invalid"
  );
}
