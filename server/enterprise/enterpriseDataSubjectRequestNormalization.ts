import type {
  DataSubjectRequest,
  StudentAccount
} from "../../src/features/enterprise/types";

export interface NormalizeDataSubjectRequestsInput {
  fallbackRequests: DataSubjectRequest[];
  requests?: DataSubjectRequest[];
  students: StudentAccount[];
  tenantId: string;
}

export function normalizeDataSubjectRequests(
  input: NormalizeDataSubjectRequestsInput
): DataSubjectRequest[] {
  const studentById = new Map(input.students.map((student) => [student.id, student]));

  return (input.requests ?? input.fallbackRequests).map((request) => ({
    ...request,
    tenantId: request.tenantId ?? input.tenantId,
    studentName: request.studentName || studentById.get(request.studentId)?.name || "Student"
  }));
}
