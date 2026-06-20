import { z } from "zod";
import type { HardenEnterpriseAiSafetyInput } from "../../src/features/enterprise/types";
import type { GeneratedResource } from "../../src/features/resource-generation/types";
import { resourceInputSchema } from "../../src/features/resource-generation/validateResourceInput";
import { EnterpriseRepositoryError } from "./enterpriseErrors";

const aiSafetyObject = <Shape extends z.ZodRawShape>(shape: Shape) =>
  z.object(shape).strict();

const safeAiSafetyTextSchema = z
  .string()
  .trim()
  .regex(
    /^[^\u0000-\u001F\u007F]*$/,
    "AI safety text cannot contain unsafe control characters."
  );

const aiSafetyIdentifierSchema = safeAiSafetyTextSchema
  .min(1)
  .max(160)
  .regex(
    /^[A-Za-z0-9._:-]+$/,
    "AI safety identifiers can only contain letters, numbers, dots, underscores, colons, or hyphens."
  );

const hardenEnterpriseAiSafetyBoundarySchema = aiSafetyObject({
  reviewNote: safeAiSafetyTextSchema.max(800).optional().or(z.literal(""))
});

const generatedResourceQuestionSchema = aiSafetyObject({
  number: z.number().int().positive().max(500),
  type: z.enum([
    "multiple_choice",
    "short_answer",
    "fill_blank",
    "true_false",
    "matching"
  ]),
  question: safeAiSafetyTextSchema.min(1).max(1200),
  options: z.array(safeAiSafetyTextSchema.max(500)).max(12).optional(),
  answer: safeAiSafetyTextSchema.max(1200).optional()
});

const generatedResourceBoundarySchema = aiSafetyObject({
  id: aiSafetyIdentifierSchema,
  title: safeAiSafetyTextSchema.min(1).max(240),
  subtitle: safeAiSafetyTextSchema.max(240).optional(),
  gradeLevel: safeAiSafetyTextSchema.min(1).max(80),
  subject: safeAiSafetyTextSchema.min(1).max(80),
  resourceType: safeAiSafetyTextSchema.min(1).max(80),
  teacherNote: safeAiSafetyTextSchema.max(1200).optional(),
  studentInstructions: safeAiSafetyTextSchema.max(2000).optional(),
  sections: z
    .array(
      aiSafetyObject({
        heading: safeAiSafetyTextSchema.min(1).max(160),
        body: safeAiSafetyTextSchema.max(4000).optional(),
        items: z.array(safeAiSafetyTextSchema.max(1000)).max(100).optional()
      })
    )
    .max(40),
  questions: z.array(generatedResourceQuestionSchema).max(80).optional(),
  vocabulary: z
    .array(
      aiSafetyObject({
        term: safeAiSafetyTextSchema.min(1).max(160),
        definition: safeAiSafetyTextSchema.min(1).max(1000)
      })
    )
    .max(200)
    .optional(),
  answerKey: z
    .array(
      aiSafetyObject({
        number: z.number().int().positive().max(500),
        answer: safeAiSafetyTextSchema.min(1).max(1200),
        explanation: safeAiSafetyTextSchema.max(1200).optional()
      })
    )
    .max(80)
    .optional(),
  governance: aiSafetyObject({
    evaluationId: aiSafetyIdentifierSchema,
    status: z.enum(["cleared", "needs_review", "blocked"]),
    riskLevel: z.enum(["low", "medium", "high"]),
    checkedAt: z.string().datetime(),
    modelProvider: z.enum(["demo", "openai", "fal", "fallback"]),
    teacherReviewRequired: z.boolean(),
    flags: z
      .array(
        aiSafetyObject({
          code: aiSafetyIdentifierSchema,
          severity: z.enum(["info", "warning", "critical"]),
          message: safeAiSafetyTextSchema.min(1).max(500)
        })
      )
      .max(50),
    provenance: aiSafetyObject({
      promptPolicyVersion: aiSafetyIdentifierSchema,
      source: z.enum(["structured_prompt"]),
      inputFingerprint: aiSafetyIdentifierSchema
    }),
    safetyNotice: safeAiSafetyTextSchema.min(1).max(1000),
    copyrightNotice: safeAiSafetyTextSchema.min(1).max(1000)
  }),
  createdAt: z.string().datetime(),
  input: resourceInputSchema
});

function parseAiSafetyInput<Output>(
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

export function validateHardenEnterpriseAiSafetyInput(
  value: unknown
): HardenEnterpriseAiSafetyInput {
  return parseAiSafetyInput(
    hardenEnterpriseAiSafetyBoundarySchema,
    value,
    "Enterprise AI safety hardening input is invalid"
  );
}

export function validateAiSafetyEvaluationResourceInput(value: unknown): GeneratedResource {
  return parseAiSafetyInput(
    generatedResourceBoundarySchema,
    value,
    "Enterprise AI safety evaluation resource input is invalid"
  );
}
