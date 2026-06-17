import { EnterpriseApiError } from "./enterpriseApiErrors";
import { isActiveStudentAccount } from "./enterpriseLocalLaunchReadiness";
import type {
  Assignment,
  AuditLogEntry,
  EnterpriseSnapshot
} from "./types";

export interface RunLocalStudentAssignmentReadInput {
  studentId: string;
  snapshot: EnterpriseSnapshot;
  auditLog: AuditLogEntry[];
  createAuditLogEntry: (
    action: AuditLogEntry["action"],
    entityType: AuditLogEntry["entityType"],
    entityId?: string,
    metadata?: AuditLogEntry["metadata"]
  ) => AuditLogEntry;
}

export interface RunLocalStudentAssignmentReadResult {
  assignments: Assignment[];
  auditLog: AuditLogEntry[];
}

export function runLocalStudentAssignmentRead({
  studentId,
  snapshot,
  auditLog,
  createAuditLogEntry
}: RunLocalStudentAssignmentReadInput): RunLocalStudentAssignmentReadResult {
  if (!snapshot.securityPolicy.allowStudentSelfAccess) {
    throw new EnterpriseApiError("Student self-access is disabled for this tenant.");
  }

  const student = snapshot.students.find((item) => item.id === studentId);
  if (!student) {
    throw new EnterpriseApiError("Student account was not found.");
  }

  if (!isActiveStudentAccount(student)) {
    throw new EnterpriseApiError("Student account is not active.");
  }

  return {
    assignments: snapshot.assignments.filter(
      (assignment) => assignment.classroomId === student.classroomId && assignment.studentVisible
    ),
    auditLog: [
      createAuditLogEntry("student.assignments.read", "student", student.id, {
        classroomId: student.classroomId,
        organizationUnitId: student.organizationUnitId || null
      }),
      ...auditLog
    ]
  };
}
