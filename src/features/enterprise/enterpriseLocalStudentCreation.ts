import type {
  AuditLogEntry,
  CreateStudentInput,
  EnterpriseSnapshot,
  StudentAccount
} from "./types";

export interface RunLocalStudentCreationInput {
  input: CreateStudentInput;
  snapshot: EnterpriseSnapshot;
  auditLog: AuditLogEntry[];
  studentId?: string;
  createAuditLogEntry: (
    action: AuditLogEntry["action"],
    entityType: AuditLogEntry["entityType"],
    entityId?: string,
    metadata?: AuditLogEntry["metadata"]
  ) => AuditLogEntry;
  recomputeSnapshot: (snapshot: EnterpriseSnapshot) => EnterpriseSnapshot;
}

export interface RunLocalStudentCreationResult {
  snapshot: EnterpriseSnapshot;
  auditLog: AuditLogEntry[];
  student: StudentAccount;
}

export function runLocalStudentCreation({
  input,
  snapshot,
  auditLog,
  studentId = `local_student_${Date.now()}`,
  createAuditLogEntry,
  recomputeSnapshot
}: RunLocalStudentCreationInput): RunLocalStudentCreationResult {
  const student: StudentAccount = {
    id: studentId,
    tenantId: snapshot.tenant.id,
    name: input.name.trim(),
    gradeLevel: input.gradeLevel,
    classroomId: input.classroomId,
    organizationUnitId: input.organizationUnitId,
    status: "active",
    activeAssignments: snapshot.assignments.filter(
      (assignment) => assignment.classroomId === input.classroomId
    ).length
  };

  return {
    snapshot: recomputeSnapshot({
      ...snapshot,
      students: [student, ...snapshot.students],
      classrooms: snapshot.classrooms.map((classroom) =>
        classroom.id === input.classroomId
          ? { ...classroom, studentCount: classroom.studentCount + 1 }
          : classroom
      )
    }),
    auditLog: [
      createAuditLogEntry("student.created", "student", student.id, {
        classroomId: input.classroomId,
        gradeLevel: input.gradeLevel,
        organizationUnitId: input.organizationUnitId ?? null
      }),
      ...auditLog
    ],
    student
  };
}
