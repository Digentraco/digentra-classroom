import type { CompleteAccessReviewInput } from "./types";

export type CompleteAccessReviewRequestBody = Omit<CompleteAccessReviewInput, "id">;

export function buildCompleteAccessReviewRequestBody(
  input: CompleteAccessReviewInput
): CompleteAccessReviewRequestBody {
  return {
    completionNote: input.completionNote,
    resolvedFindingIds: input.resolvedFindingIds
  };
}
