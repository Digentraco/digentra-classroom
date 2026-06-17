import type {
  AuditLogEntry,
  ClassroomGroup,
  CreateClassroomInput,
  EnterpriseSnapshot
} from "./types";

export interface RunLocalClassroomCreationInput {
  input: CreateClassroomInput;
  snapshot: EnterpriseSnapshot;
  auditLog: AuditLogEntry[];
  classroomId?: string;
  createAuditLogEntry: (
    action: AuditLogEntry["action"],
    entityType: AuditLogEntry["entityType"],
    entityId?: string,
    metadata?: AuditLogEntry["metadata"]
  ) => AuditLogEntry;
}

export interface RunLocalClassroomCreationResult {
  snapshot: EnterpriseSnapshot;
  auditLog: AuditLogEntry[];
  classroom: ClassroomGroup;
}

export function runLocalClassroomCreation({
  input,
  snapshot,
  auditLog,
  classroomId = `local_class_${Date.now()}`,
  createAuditLogEntry
}: RunLocalClassroomCreationInput): RunLocalClassroomCreationResult {
  const classroom: ClassroomGroup = {
    id: classroomId,
    tenantId: snapshot.tenant.id,
    name: input.name.trim(),
    gradeLevel: input.gradeLevel,
    teacherId: input.teacherId,
    studentCount: input.studentCount ?? 0,
    subjectFocus: input.subjectFocus
  };

  return {
    snapshot: {
      ...snapshot,
      classrooms: [classroom, ...snapshot.classrooms]
    },
    auditLog: [
      createAuditLogEntry("classroom.created", "classroom", classroom.id, {
        teacherId: input.teacherId,
        gradeLevel: input.gradeLevel
      }),
      ...auditLog
    ],
    classroom
  };
}
