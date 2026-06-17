import {
  buildAccessReviewReadinessCompletionInput,
  buildAccessReviewReadinessCreationInput,
  selectCompletedAccessReview,
  selectOpenAccessReview
} from "./enterpriseAccessReviewReadiness";
import type {
  AccessReviewResult,
  CompleteAccessReviewInput,
  CreateAccessReviewInput,
  EnterpriseProcurementReadinessPacket,
  EnterpriseSnapshot,
  EnterpriseTrustEvidencePacket,
  HardenEnterpriseAccessReviewInput,
  HardenEnterpriseAccessReviewResult
} from "./types";

export interface RunLocalAccessReviewReadinessHardeningInput {
  actorName: string;
  buildProcurementReadiness: () => EnterpriseProcurementReadinessPacket;
  buildTrustEvidence: () => EnterpriseTrustEvidencePacket;
  completeAccessReview: (input: CompleteAccessReviewInput) => Promise<AccessReviewResult>;
  createAccessReview: (input?: CreateAccessReviewInput) => Promise<AccessReviewResult>;
  input?: HardenEnterpriseAccessReviewInput;
  snapshot: EnterpriseSnapshot;
}

export async function runLocalAccessReviewReadinessHardening({
  actorName,
  buildProcurementReadiness,
  buildTrustEvidence,
  completeAccessReview,
  createAccessReview,
  input = {},
  snapshot
}: RunLocalAccessReviewReadinessHardeningInput): Promise<HardenEnterpriseAccessReviewResult> {
  const completedReview = selectCompletedAccessReview(snapshot.accessReviews);

  if (completedReview) {
    return {
      snapshot,
      review: completedReview,
      createdReview: false,
      completedReview: false,
      procurementReadiness: buildProcurementReadiness(),
      trustEvidence: buildTrustEvidence()
    };
  }

  let review = selectOpenAccessReview(snapshot.accessReviews);
  let createdReview = false;

  if (!review) {
    const created = await createAccessReview(buildAccessReviewReadinessCreationInput(input));
    review = created.review;
    createdReview = true;
  }

  const completed = await completeAccessReview(
    buildAccessReviewReadinessCompletionInput({
      actorName,
      completionNote: input.completionNote,
      review
    })
  );

  return {
    snapshot: completed.snapshot,
    review: completed.review,
    createdReview,
    completedReview: true,
    procurementReadiness: buildProcurementReadiness(),
    trustEvidence: buildTrustEvidence()
  };
}
