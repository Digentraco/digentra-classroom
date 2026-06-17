import type {
  CreateStudentSubmissionInput,
  ReviewStudentSubmissionInput,
  UpdateAssignmentDeliveryInput,
  UpdateCurriculumStandardInput,
  UpsertAssignmentRubricInput
} from "./types";

export type UpdateAssignmentDeliveryRequestBody = Omit<
  UpdateAssignmentDeliveryInput,
  "assignmentId"
>;
export type UpsertAssignmentRubricRequestBody = Omit<
  UpsertAssignmentRubricInput,
  "assignmentId"
>;
export type UpdateCurriculumStandardRequestBody = Omit<
  UpdateCurriculumStandardInput,
  "id"
>;
export type CreateStudentSubmissionRequestBody = Omit<
  CreateStudentSubmissionInput,
  "assignmentId"
>;
export type ReviewStudentSubmissionRequestBody = Omit<
  ReviewStudentSubmissionInput,
  "submissionId"
>;

export function buildUpdateAssignmentDeliveryRequestBody(
  input: UpdateAssignmentDeliveryInput
): UpdateAssignmentDeliveryRequestBody {
  return {
    action: input.action,
    note: input.note
  };
}

export function buildUpsertAssignmentRubricRequestBody(
  input: UpsertAssignmentRubricInput
): UpsertAssignmentRubricRequestBody {
  return {
    title: input.title,
    standardIds: input.standardIds,
    criteria: input.criteria
  };
}

export function buildUpdateCurriculumStandardRequestBody(
  input: UpdateCurriculumStandardInput
): UpdateCurriculumStandardRequestBody {
  return {
    code: input.code,
    subject: input.subject,
    gradeBand: input.gradeBand,
    strand: input.strand,
    description: input.description
  };
}

export function buildCreateStudentSubmissionRequestBody(
  input: CreateStudentSubmissionInput
): CreateStudentSubmissionRequestBody {
  return {
    studentId: input.studentId,
    responseText: input.responseText
  };
}

export function buildReviewStudentSubmissionRequestBody(
  input: ReviewStudentSubmissionInput
): ReviewStudentSubmissionRequestBody {
  return {
    score: input.score,
    maxScore: input.maxScore,
    feedback: input.feedback,
    rubricScores: input.rubricScores,
    returnToStudent: input.returnToStudent
  };
}
