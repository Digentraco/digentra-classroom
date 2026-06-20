import type { ResourceInput } from "../../src/features/resource-generation/types";
import { resourceInputSchema } from "../../src/features/resource-generation/validateResourceInput";
import { EnterpriseRepositoryError } from "./enterpriseErrors";

export function validateAiGenerationPolicyPreflightResourceInput(
  value: unknown
): ResourceInput {
  const result = resourceInputSchema.safeParse(value);

  if (!result.success) {
    throw new EnterpriseRepositoryError(
      400,
      `Enterprise AI generation policy preflight input is invalid: ${result.error.issues
        .map((issue) => issue.message)
        .join("; ")}`
    );
  }

  return result.data;
}
