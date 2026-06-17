import type {
  AccessReview,
  CompleteAccessReviewInput,
  CreateAccessReviewInput,
  HardenEnterpriseAccessReviewInput
} from "./types";

export function defaultEnterpriseAccessReviewCompletionNote(actorName: string): string {
  return `Renewal access review completed by ${actorName}; privileged access, sessions, and open findings were reviewed for procurement evidence.`;
}

export function selectCompletedAccessReview(
  reviews: AccessReview[]
): AccessReview | undefined {
  return reviews.find((review) => review.status === "completed");
}

export function selectOpenAccessReview(
  reviews: AccessReview[]
): AccessReview | undefined {
  return reviews.find((review) => review.status === "open");
}

export function buildAccessReviewReadinessCreationInput(
  input: HardenEnterpriseAccessReviewInput
): CreateAccessReviewInput {
  const request: CreateAccessReviewInput = {};

  if (input.periodStart !== undefined) {
    request.periodStart = input.periodStart;
  }

  if (input.periodEnd !== undefined) {
    request.periodEnd = input.periodEnd;
  }

  return request;
}

export function accessReviewWasCreatedForReadiness(input: {
  existingReviews: AccessReview[];
  review: AccessReview;
}): boolean {
  return !input.existingReviews.some((review) => review.id === input.review.id);
}

export function buildAccessReviewReadinessCompletionInput(input: {
  actorName: string;
  completionNote?: string;
  review: AccessReview;
}): CompleteAccessReviewInput {
  return {
    id: input.review.id,
    completionNote:
      input.completionNote?.trim() || defaultEnterpriseAccessReviewCompletionNote(input.actorName),
    resolvedFindingIds: input.review.findings.map((finding) => finding.id)
  };
}
