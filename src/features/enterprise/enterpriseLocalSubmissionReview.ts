import { EnterpriseApiError } from "./enterpriseApiErrors";
import {
  localMasteryBandFromScore,
  withEnterpriseSnapshotDefaults
} from "./enterpriseLocalSnapshotDefaults";
import {
  AuditLogEntry,
  EnterpriseSnapshot,
  ReviewStudentSubmissionInput,
  StudentSubmission
} from "./types";

export interface RunLocalStudentSubmissionReviewInput {
  input: ReviewStudentSubmissionInput;
  snapshot: EnterpriseSnapshot;
  auditLog: AuditLogEntry[];
  now?: string;
  createAuditLogEntry: (
    action: AuditLogEntry["action"],
    entityType: AuditLogEntry["entityType"],
    entityId?: string,
    metadata?: AuditLogEntry["metadata"]
  ) => AuditLogEntry;
}

export interface RunLocalStudentSubmissionReviewResult {
  snapshot: EnterpriseSnapshot;
  auditLog: AuditLogEntry[];
}

export function runLocalStudentSubmissionReview({
  input,
  snapshot,
  auditLog,
  now = new Date().toISOString(),
  createAuditLogEntry
}: RunLocalStudentSubmissionReviewInput): RunLocalStudentSubmissionReviewResult {
  const submission = snapshot.studentSubmissions.find(
    (item) => item.id === input.submissionId
  );

  if (!submission) {
    throw new EnterpriseApiError("Student submission was not found.");
  }

  const assignment = snapshot.assignments.find((item) => item.id === submission.assignmentId);
  const rubricScores = input.rubricScores?.length
    ? input.rubricScores.map((score) => {
        const criterion = assignment?.rubric?.criteria.find(
          (item) => item.id === score.criterionId
        );

        if (!criterion) {
          throw new EnterpriseApiError(`Rubric criterion was not found: ${score.criterionId}`);
        }

        return {
          criterionId: criterion.id,
          label: criterion.label,
          score: Math.max(0, Math.min(criterion.maxScore, score.score)),
          maxScore: criterion.maxScore,
          feedback: score.feedback?.trim() || undefined,
          standardIds: criterion.standardIds
        };
      })
    : undefined;
  const rubricTotal = rubricScores?.reduce(
    (total, score) => ({
      score: total.score + score.score,
      maxScore: total.maxScore + score.maxScore
    }),
    { score: 0, maxScore: 0 }
  );
  const finalScore = rubricTotal?.maxScore ? rubricTotal.score : input.score;
  const finalMaxScore = rubricTotal?.maxScore || input.maxScore;
  const reviewedSubmission: StudentSubmission = {
    ...submission,
    status: input.returnToStudent ? "returned" : "reviewed",
    score: finalScore,
    maxScore: finalMaxScore,
    masteryBand: localMasteryBandFromScore(finalScore, finalMaxScore),
    rubricScores,
    feedback: input.feedback.trim(),
    reviewedAt: now,
    reviewedById: snapshot.user.id,
    reviewedByName: snapshot.user.name,
    returnedAt: input.returnToStudent ? now : submission.returnedAt
  };
  const nextSnapshot = withEnterpriseSnapshotDefaults({
    ...snapshot,
    studentSubmissions: snapshot.studentSubmissions.map((item) =>
      item.id === submission.id ? reviewedSubmission : item
    )
  });
  const nextAuditLog = [
    createAuditLogEntry("assignment.submission.reviewed", "assignment", submission.assignmentId, {
      submissionId: submission.id,
      studentId: submission.studentId,
      score: finalScore,
      maxScore: finalMaxScore,
      rubricCriteria: rubricScores?.length ?? 0
    }),
    ...auditLog
  ];

  return {
    snapshot: nextSnapshot,
    auditLog: nextAuditLog
  };
}
