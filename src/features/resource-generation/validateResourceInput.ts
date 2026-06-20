import { z } from "zod";
import { ResourceInput } from "./types";

const safeResourceInputTextSchema = z
  .string()
  .trim()
  .regex(
    /^[^\u0000-\u001F\u007F]*$/,
    "Resource input text cannot contain unsafe control characters."
  );

export const resourceInputSchema = z.object({
  resourceType: z.enum([
    "worksheet",
    "quiz",
    "flashcards",
    "vocabulary",
    "exit_ticket",
    "infographic"
  ]),
  subject: z.enum([
    "science",
    "social_studies",
    "history",
    "geography",
    "english_language_arts",
    "esl",
    "general"
  ]),
  gradeLevel: safeResourceInputTextSchema.min(1, "Choose a grade level.").max(80),
  difficulty: z.enum(["easy", "medium", "hard"]),
  detailLevel: z.enum(["short", "standard", "detailed"]),
  questionCount: z.number().int().min(1).max(30),
  includeAnswerKey: z.boolean(),
  visualStyle: z.enum([
    "clean",
    "kid_friendly",
    "minimal",
    "illustrated",
    "low_ink"
  ]),
  colorMode: z.enum(["color", "black_white", "low_ink"]),
  topic: safeResourceInputTextSchema.min(3, "Add a topic or instruction.").max(1000)
}).strict();

export function validateResourceInput(input: ResourceInput): string[] {
  const result = resourceInputSchema.safeParse(input);

  if (result.success) {
    return [];
  }

  return result.error.issues.map((issue) => issue.message);
}
