import type {
  EnterpriseSnapshot,
  StudentSubmission
} from "./types";

export type EnterpriseStudentSubmissionAssignmentSummary = {
  assignmentId: string;
  averageScore?: number;
  reviewedCount: number;
  studentCompletionRate: number;
  submittedCount: number;
};

export type EnterpriseStudentSubmissionMutationWireResult = {
  assignmentSummary: EnterpriseStudentSubmissionAssignmentSummary;
  snapshot?: EnterpriseSnapshot;
  submission: StudentSubmission;
};

export type EnterpriseStudentSubmissionMutationResult = {
  assignmentSummary: EnterpriseStudentSubmissionAssignmentSummary;
  snapshot: EnterpriseSnapshot;
  submission: StudentSubmission;
};

const submissionResultAllowedKeys = new Set([
  "assignmentSummary",
  "snapshot",
  "submission"
]);

const assignmentSummaryAllowedKeys = new Set([
  "assignmentId",
  "averageScore",
  "reviewedCount",
  "studentCompletionRate",
  "submittedCount"
]);

const submissionAllowedKeys = new Set([
  "assignmentId",
  "classroomId",
  "feedback",
  "id",
  "masteryBand",
  "maxScore",
  "responseText",
  "returnedAt",
  "reviewedAt",
  "reviewedById",
  "reviewedByName",
  "rubricScores",
  "score",
  "status",
  "studentId",
  "studentName",
  "submittedAt",
  "tenantId"
]);

const sensitiveSubmissionKeyPattern =
  /(api|authorization|bearer|connection|cookie|credential|database|jwt|password|private|secret|session|signature|token|webhook)/i;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function hasSensitiveKey(value: unknown): boolean {
  if (!isRecord(value)) {
    return Array.isArray(value) && value.some((item) => hasSensitiveKey(item));
  }

  return Object.entries(value).some(([key, child]) =>
    sensitiveSubmissionKeyPattern.test(key) || hasSensitiveKey(child)
  );
}

function isEnterpriseSnapshot(value: unknown): value is EnterpriseSnapshot {
  return (
    isRecord(value) &&
    Array.isArray(value.assignments) &&
    isRecord(value.tenant) &&
    isRecord(value.user)
  );
}

function isSubmissionStatus(value: unknown): value is StudentSubmission["status"] {
  return (
    value === "not_started" ||
    value === "submitted" ||
    value === "reviewed" ||
    value === "returned"
  );
}

function isMasteryBand(value: unknown): value is NonNullable<StudentSubmission["masteryBand"]> {
  return (
    value === "developing" ||
    value === "approaching" ||
    value === "secure" ||
    value === "advanced"
  );
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function isAssignmentSummary(value: unknown): value is EnterpriseStudentSubmissionAssignmentSummary {
  return (
    isRecord(value) &&
    !hasSensitiveKey(value) &&
    Object.keys(value).every((key) => assignmentSummaryAllowedKeys.has(key)) &&
    typeof value.assignmentId === "string" &&
    isFiniteNumber(value.reviewedCount) &&
    isFiniteNumber(value.studentCompletionRate) &&
    value.studentCompletionRate >= 0 &&
    value.studentCompletionRate <= 1 &&
    isFiniteNumber(value.submittedCount) &&
    (value.averageScore === undefined ||
      (isFiniteNumber(value.averageScore) && value.averageScore >= 0 && value.averageScore <= 1))
  );
}

function isStudentSubmission(value: unknown): value is StudentSubmission {
  return (
    isRecord(value) &&
    !hasSensitiveKey(value) &&
    Object.keys(value).every((key) => submissionAllowedKeys.has(key)) &&
    typeof value.id === "string" &&
    typeof value.tenantId === "string" &&
    typeof value.assignmentId === "string" &&
    typeof value.studentId === "string" &&
    typeof value.studentName === "string" &&
    typeof value.classroomId === "string" &&
    isSubmissionStatus(value.status) &&
    typeof value.responseText === "string" &&
    typeof value.submittedAt === "string" &&
    isFiniteNumber(value.maxScore) &&
    value.maxScore > 0 &&
    (value.masteryBand === undefined || isMasteryBand(value.masteryBand)) &&
    (value.score === undefined || isFiniteNumber(value.score))
  );
}

function isSubmissionWireResult(
  result: EnterpriseStudentSubmissionMutationWireResult
): result is EnterpriseStudentSubmissionMutationWireResult {
  return (
    isRecord(result) &&
    Object.keys(result).every((key) => submissionResultAllowedKeys.has(key)) &&
    isAssignmentSummary(result.assignmentSummary) &&
    isStudentSubmission(result.submission) &&
    result.assignmentSummary.assignmentId === result.submission.assignmentId
  );
}

export function hydrateEnterpriseStudentSubmissionMutationResult(
  previousSnapshot: EnterpriseSnapshot,
  result: EnterpriseStudentSubmissionMutationWireResult
): EnterpriseStudentSubmissionMutationResult {
  if (!isSubmissionWireResult(result)) {
    throw new Error("Invalid enterprise student submission mutation result.");
  }

  if (isEnterpriseSnapshot(result.snapshot)) {
    return {
      assignmentSummary: result.assignmentSummary,
      snapshot: result.snapshot,
      submission: result.submission
    };
  }

  if (result.submission.tenantId !== previousSnapshot.tenant.id) {
    throw new Error("Student submission mutation cannot hydrate a cross-tenant submission.");
  }

  const assignment = previousSnapshot.assignments.find(
    (candidate) => candidate.id === result.submission.assignmentId
  );

  if (!assignment) {
    throw new Error("Student submission mutation cannot hydrate a missing assignment.");
  }

  const student = previousSnapshot.students.find(
    (candidate) => candidate.id === result.submission.studentId
  );

  if (!student || student.classroomId !== result.submission.classroomId) {
    throw new Error("Student submission mutation cannot hydrate a missing student.");
  }

  if (assignment.classroomId !== result.submission.classroomId) {
    throw new Error("Student submission mutation cannot hydrate a cross-classroom submission.");
  }

  const existingSubmission = previousSnapshot.studentSubmissions.find((candidate) =>
    candidate.id === result.submission.id ||
    (
      candidate.assignmentId === result.submission.assignmentId &&
      candidate.studentId === result.submission.studentId
    )
  );
  const studentSubmissions = existingSubmission
    ? previousSnapshot.studentSubmissions.map((candidate) =>
        candidate.id === existingSubmission.id ? result.submission : candidate
      )
    : [result.submission, ...previousSnapshot.studentSubmissions];

  return {
    assignmentSummary: result.assignmentSummary,
    snapshot: {
      ...previousSnapshot,
      assignments: previousSnapshot.assignments.map((candidate) =>
        candidate.id === result.assignmentSummary.assignmentId
          ? {
              ...candidate,
              averageScore: result.assignmentSummary.averageScore ?? candidate.averageScore,
              reviewedCount: result.assignmentSummary.reviewedCount,
              studentCompletionRate: result.assignmentSummary.studentCompletionRate,
              submittedCount: result.assignmentSummary.submittedCount
            }
          : candidate
      ),
      studentSubmissions
    },
    submission: result.submission
  };
}
