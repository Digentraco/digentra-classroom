import { z } from "zod";
import type {
  CreateAssignmentInput,
  CreateStudentSubmissionInput,
  EnterpriseRole,
  HardenEnterpriseLmsReadinessInput,
  RetryLmsSyncRunInput,
  ReviewStudentSubmissionInput,
  SyncAssignmentToLmsInput,
  UpdateAssignmentDeliveryInput,
  UpsertAssignmentRubricInput
} from "../../src/features/enterprise/types";
import { generatedResourceSchema } from "../schemas/generatedResourceSchema";
import { EnterpriseRepositoryError } from "./enterpriseErrors";

const learningObject = <Shape extends z.ZodRawShape>(shape: Shape) =>
  z.object(shape).strict();

const learningIdSchema = z
  .string()
  .trim()
  .min(1)
  .max(160)
  .regex(/^[A-Za-z0-9_.:-]+$/, "Learning identifiers must be stable safe identifiers.");

const learningTextSchema = z
  .string()
  .trim()
  .regex(
    /^[^\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]+$/,
    "Learning workflow text cannot contain unsafe control characters."
  );

const learningResourceTypeSchema = z.enum([
  "worksheet",
  "quiz",
  "flashcards",
  "vocabulary",
  "exit_ticket",
  "infographic"
]);

export interface StudentAssignmentsReadInput {
  studentId: string;
}

export interface LearningWorkflowActorContext {
  id: string;
  roles: EnterpriseRole[];
  tenantId: string;
}

const learningRoleSchema = z.enum([
  "owner",
  "school_admin",
  "curriculum_lead",
  "teacher",
  "student",
  "reviewer"
]);

const learningWorkflowActorBoundarySchema = z.object({
  id: learningIdSchema,
  roles: z.array(learningRoleSchema).min(1).max(6),
  tenantId: learningIdSchema
}).passthrough();

const createAssignmentBoundarySchema = learningObject({
  title: learningTextSchema.min(1).max(120),
  classroomId: learningIdSchema,
  resourceType: learningResourceTypeSchema,
  dueAt: z.string().datetime(),
  resource: generatedResourceSchema.strict(),
  approvalId: learningIdSchema.optional()
});

const updateAssignmentDeliveryBoundarySchema = learningObject({
  assignmentId: learningIdSchema,
  action: z.enum(["publish", "close", "remind"]),
  note: learningTextSchema.max(500).optional()
});

const upsertAssignmentRubricCriterionBoundarySchema = learningObject({
  id: learningIdSchema.max(80).optional(),
  label: learningTextSchema.min(1).max(80),
  description: learningTextSchema.min(1).max(300),
  maxScore: z.number().int().min(1).max(20),
  standardIds: z.array(learningIdSchema).max(8).default([])
});

const upsertAssignmentRubricBoundarySchema = learningObject({
  assignmentId: learningIdSchema,
  title: learningTextSchema.min(1).max(120),
  standardIds: z.array(learningIdSchema).max(12).default([]),
  criteria: z.array(upsertAssignmentRubricCriterionBoundarySchema).max(8)
});

const createStudentSubmissionBoundarySchema = learningObject({
  assignmentId: learningIdSchema,
  studentId: learningIdSchema,
  responseText: learningTextSchema.min(1).max(4000)
});

const readStudentAssignmentsBoundarySchema = learningObject({
  studentId: learningIdSchema
});

const reviewStudentSubmissionBoundarySchema = learningObject({
  submissionId: learningIdSchema,
  score: z.number().min(0).max(100),
  maxScore: z.number().min(1).max(100),
  feedback: learningTextSchema.min(1).max(1200),
  rubricScores: z
    .array(
      learningObject({
        criterionId: learningIdSchema,
        score: z.number().min(0).max(100),
        feedback: learningTextSchema.max(300).optional()
      })
    )
    .max(8)
    .optional(),
  returnToStudent: z.boolean().optional()
}).refine((input) => input.score <= input.maxScore, {
  message: "score must be less than or equal to maxScore"
});

const syncAssignmentToLmsBoundarySchema = learningObject({
  assignmentId: learningIdSchema,
  integrationId: learningIdSchema
});

const retryLmsSyncRunBoundarySchema = learningObject({
  runId: learningIdSchema,
  integrationId: learningIdSchema.optional()
});

const hardenEnterpriseLmsReadinessBoundarySchema = learningObject({
  integrationId: learningIdSchema.optional(),
  syncDeliveredAssignments: z.boolean().optional(),
  retryFailedRuns: z.boolean().optional(),
  completeChecklist: z.boolean().optional(),
  note: learningTextSchema.max(800).optional().or(z.literal(""))
})
  .superRefine((input, context) => {
    const hasSelectedAction =
      input.syncDeliveredAssignments === true ||
      input.retryFailedRuns === true ||
      input.completeChecklist === true ||
      Boolean(input.note?.trim());

    if (!hasSelectedAction) {
      context.addIssue({
        code: "custom",
        message: "LMS readiness hardening requires at least one action or note."
      });
    }
  });

function parseLearningInput<Output>(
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

export function validateCreateAssignmentInput(value: unknown): CreateAssignmentInput {
  return parseLearningInput(
    createAssignmentBoundarySchema,
    value,
    "Enterprise assignment creation input is invalid"
  ) as CreateAssignmentInput;
}

export function validateLearningWorkflowActor(
  value: unknown,
  errorPrefix = "Enterprise learning workflow actor is invalid"
): LearningWorkflowActorContext {
  return parseLearningInput(
    learningWorkflowActorBoundarySchema,
    value,
    errorPrefix
  );
}

export function validateUpdateAssignmentDeliveryInput(
  value: unknown
): UpdateAssignmentDeliveryInput {
  return parseLearningInput(
    updateAssignmentDeliveryBoundarySchema,
    value,
    "Enterprise assignment delivery input is invalid"
  );
}

export function validateUpsertAssignmentRubricInput(
  value: unknown
): UpsertAssignmentRubricInput {
  return parseLearningInput(
    upsertAssignmentRubricBoundarySchema,
    value,
    "Enterprise assignment rubric input is invalid"
  );
}

export function validateCreateStudentSubmissionInput(
  value: unknown
): CreateStudentSubmissionInput {
  return parseLearningInput(
    createStudentSubmissionBoundarySchema,
    value,
    "Enterprise student submission creation input is invalid"
  );
}

export function validateReadStudentAssignmentsInput(
  value: unknown
): StudentAssignmentsReadInput {
  return parseLearningInput(
    readStudentAssignmentsBoundarySchema,
    value,
    "Enterprise student assignments read input is invalid"
  );
}

export function validateReviewStudentSubmissionInput(
  value: unknown
): ReviewStudentSubmissionInput {
  return parseLearningInput(
    reviewStudentSubmissionBoundarySchema,
    value,
    "Enterprise student submission review input is invalid"
  );
}

export function validateSyncAssignmentToLmsInput(value: unknown): SyncAssignmentToLmsInput {
  return parseLearningInput(
    syncAssignmentToLmsBoundarySchema,
    value,
    "Enterprise LMS assignment sync input is invalid"
  );
}

export function validateRetryLmsSyncRunInput(value: unknown): RetryLmsSyncRunInput {
  return parseLearningInput(
    retryLmsSyncRunBoundarySchema,
    value,
    "Enterprise LMS sync retry input is invalid"
  );
}

export function validateHardenEnterpriseLmsReadinessInput(
  value: unknown
): HardenEnterpriseLmsReadinessInput {
  return parseLearningInput(
    hardenEnterpriseLmsReadinessBoundarySchema,
    value,
    "Enterprise LMS readiness hardening input is invalid"
  );
}
