import type {
  AuditLogEntry,
  CreateTeacherSeatInput,
  EnterpriseSnapshot,
  TeacherSeat
} from "./types";

export interface RunLocalTeacherSeatCreationInput {
  input: CreateTeacherSeatInput;
  snapshot: EnterpriseSnapshot;
  auditLog: AuditLogEntry[];
  now?: string;
  teacherId?: string;
  createAuditLogEntry: (
    action: AuditLogEntry["action"],
    entityType: AuditLogEntry["entityType"],
    entityId?: string,
    metadata?: AuditLogEntry["metadata"]
  ) => AuditLogEntry;
  recomputeSnapshot: (snapshot: EnterpriseSnapshot) => EnterpriseSnapshot;
}

export interface RunLocalTeacherSeatCreationResult {
  snapshot: EnterpriseSnapshot;
  auditLog: AuditLogEntry[];
  teacher: TeacherSeat;
}

export function runLocalTeacherSeatCreation({
  input,
  snapshot,
  auditLog,
  now = new Date().toISOString(),
  teacherId = `local_teacher_${Date.now()}`,
  createAuditLogEntry,
  recomputeSnapshot
}: RunLocalTeacherSeatCreationInput): RunLocalTeacherSeatCreationResult {
  const teacher: TeacherSeat = {
    id: teacherId,
    tenantId: snapshot.tenant.id,
    name: input.name.trim(),
    email: input.email.trim().toLowerCase(),
    organizationUnitId: input.organizationUnitId,
    roles: input.roles,
    status: "invited",
    resourcesCreated: 0,
    lastActiveAt: now
  };

  return {
    snapshot: recomputeSnapshot({
      ...snapshot,
      teachers: [teacher, ...snapshot.teachers]
    }),
    auditLog: [
      createAuditLogEntry("teacher.invited", "teacher", teacher.id, {
        email: teacher.email,
        organizationUnitId: input.organizationUnitId ?? null,
        roles: input.roles.join(",")
      }),
      ...auditLog
    ],
    teacher
  };
}
