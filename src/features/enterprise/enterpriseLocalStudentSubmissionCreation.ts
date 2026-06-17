import { EnterpriseApiError } from "./enterpriseApiErrors";
import { isActiveStudentAccount } from "./enterpriseLocalLaunchReadiness";
import { withEnterpriseSnapshotDefaults } from "./enterpriseLocalSnapshotDefaults";
import {
  AuditLogEntry,
  CreateStudentSubmissionInput,
  EnterpriseSnapshot,
  StudentSubmission
} from "./types";

export interface RunLocalStudentSubmissionCreationInput {
  input: CreateStudentSubmissionInput;
  snapshot: EnterpriseSnapshot;
  auditLog: AuditLogEntry[];
  now?: string;
  submissionId?: string;
  createAuditLogEntry: (
    action: AuditLogEntry["action"],
    entityType: AuditLogEntry["entityType"],
    entityId?: string,
    metadata?: AuditLogEntry["metadata"]
  ) => AuditLogEntry;
}

export interface RunLocalStudentSubmissionCreationResult {
  snapshot: EnterpriseSnapshot;
  auditLog: AuditLogEntry[];
  submission: StudentSubmission;
}

export function runLocalStudentSubmissionCreation({
  input,
  snapshot,
  auditLog,
  now = new Date().toISOString(),
  submissionId = `local_sub_${Date.now()}`,
  createAuditLogEntry
}: RunLocalStudentSubmissionCreationInput): RunLocalStudentSubmissionCreationResult {
  const assignment = snapshot.assignments.find((item) => item.id === input.assignmentId);
  const student = snapshot.students.find((item) => item.id === input.studentId);

  if (!assignment || !student) {
    throw new EnterpriseApiError("Assignment and student are required for submission.");
  }

  if (!isActiveStudentAccount(student)) {
    throw new EnterpriseApiError("Student account is not active.");
  }

  if (!assignment.studentVisible || assignment.deliveryStatus !== "delivered") {
    throw new EnterpriseApiError("Assignment is not open for student submissions.");
  }

  const existingSubmission = snapshot.studentSubmissions.find(
    (submission) =>
      submission.assignmentId === assignment.id && submission.studentId === student.id
  );
  const submission: StudentSubmission = {
    ...(existingSubmission ?? {
      id: submissionId,
      tenantId: snapshot.tenant.id,
      assignmentId: assignment.id,
      studentId: student.id,
      studentName: student.name,
      classroomId: student.classroomId,
      maxScore: 10
    }),
    status: "submitted",
    responseText: input.responseText.trim(),
    submittedAt: now,
    reviewedAt: undefined,
    reviewedById: undefined,
    reviewedByName: undefined,
    score: undefined,
    masteryBand: undefined,
    feedback: undefined,
    returnedAt: undefined
  };
  const studentSubmissions = existingSubmission
    ? snapshot.studentSubmissions.map((item) =>
        item.id === existingSubmission.id ? submission : item
      )
    : [submission, ...snapshot.studentSubmissions];
  const nextSnapshot = withEnterpriseSnapshotDefaults({
    ...snapshot,
    studentSubmissions
  });

  return {
    snapshot: nextSnapshot,
    auditLog: [
      createAuditLogEntry("assignment.submission.created", "assignment", assignment.id, {
        submissionId: submission.id,
        studentId: student.id
      }),
      ...auditLog
    ],
    submission
  };
}
