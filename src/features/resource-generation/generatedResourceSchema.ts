import { z } from "zod";
import { resourceInputSchema } from "./validateResourceInput";

export const generatedQuestionSchema = z.object({
  number: z.number().int().positive(),
  type: z.enum([
    "multiple_choice",
    "short_answer",
    "fill_blank",
    "true_false",
    "matching"
  ]),
  question: z.string().min(1),
  options: z.array(z.string()).optional().default([]),
  answer: z.string().optional()
});

export const generatedResourceSchema = z.object({
  id: z.string(),
  title: z.string().min(1),
  subtitle: z.string().optional(),
  gradeLevel: z.string().min(1),
  subject: z.string().min(1),
  resourceType: z.string().min(1),
  teacherNote: z.string().optional(),
  studentInstructions: z.string().optional(),
  sections: z
    .array(
      z.object({
        heading: z.string().min(1),
        body: z.string().optional(),
        items: z.array(z.string()).optional().default([])
      })
    )
    .default([]),
  questions: z.array(generatedQuestionSchema).optional().default([]),
  vocabulary: z
    .array(
      z.object({
        term: z.string().min(1),
        definition: z.string().min(1)
      })
    )
    .optional()
    .default([]),
  answerKey: z
    .array(
      z.object({
        number: z.number().int().positive(),
        answer: z.string().min(1),
        explanation: z.string().optional()
      })
    )
    .optional()
    .default([]),
  governance: z
    .object({
      evaluationId: z.string(),
      status: z.enum(["cleared", "needs_review", "blocked"]),
      riskLevel: z.enum(["low", "medium", "high"]),
      checkedAt: z.string(),
      modelProvider: z.enum(["demo", "openai", "fal", "google", "fallback"]),
      teacherReviewRequired: z.boolean(),
      flags: z
        .array(
          z.object({
            code: z.string(),
            severity: z.enum(["info", "warning", "critical"]),
            message: z.string()
          })
        )
        .default([]),
      provenance: z.object({
        promptPolicyVersion: z.string(),
        source: z.enum(["structured_prompt"]),
        inputFingerprint: z.string()
      }),
      safetyNotice: z.string(),
      copyrightNotice: z.string()
    })
    .optional(),
  createdAt: z.string(),
  input: resourceInputSchema
});
