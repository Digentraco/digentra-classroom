import type {
  Assignment,
  ClassroomGroup,
  StudentSubmission
} from "../../src/features/enterprise/types";

function scoreRateForSubmission(submission: StudentSubmission): number {
  if (submission.rubricScores?.length) {
    const scored = submission.rubricScores.reduce(
      (total, item) => ({
        score: total.score + item.score,
        maxScore: total.maxScore + item.maxScore
      }),
      { score: 0, maxScore: 0 }
    );

    return scored.maxScore ? scored.score / scored.maxScore : 0;
  }

  return (submission.score ?? 0) / submission.maxScore;
}

export function applySubmissionSummaries(
  assignments: Assignment[],
  submissions: StudentSubmission[],
  classrooms: ClassroomGroup[]
): Assignment[] {
  return assignments.map((assignment) => {
    const assignmentSubmissions = submissions.filter(
      (submission) => submission.assignmentId === assignment.id
    );
    const reviewedSubmissions = assignmentSubmissions.filter(
      (submission) =>
        ["reviewed", "returned"].includes(submission.status) &&
        Number.isFinite(submission.score) &&
        Number.isFinite(submission.maxScore) &&
        submission.maxScore > 0
    );
    const averageScore = reviewedSubmissions.length
      ? reviewedSubmissions.reduce(
          (total, submission) => total + scoreRateForSubmission(submission),
          0
        ) / reviewedSubmissions.length
      : assignment.averageScore;
    const classroom = classrooms.find((item) => item.id === assignment.classroomId);
    const studentCompletionRate = assignmentSubmissions.length
      ? assignmentSubmissions.length /
        Math.max(
          1,
          classroom?.studentCount ?? assignmentSubmissions.length
        )
      : assignment.studentCompletionRate;

    return {
      ...assignment,
      submittedCount: assignmentSubmissions.length,
      reviewedCount: reviewedSubmissions.length,
      averageScore: Number.isFinite(averageScore)
        ? Math.round((averageScore ?? 0) * 100) / 100
        : undefined,
      studentCompletionRate: Math.round(studentCompletionRate * 100) / 100
    };
  });
}
