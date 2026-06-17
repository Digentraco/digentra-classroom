import type {
  ClassroomGroup,
  EnterpriseRole,
  StudentAccount,
  TeacherSeat
} from "../../src/features/enterprise/types";
import { uniqueRoles } from "./enterpriseIdentityNormalization";

export function normalizeTeacherSeats(input: {
  teachers: TeacherSeat[];
  tenantId: string;
  fallbackOrganizationUnitId?: string;
}): TeacherSeat[] {
  return input.teachers.map((teacher) => ({
    ...teacher,
    tenantId: teacher.tenantId ?? input.tenantId,
    organizationUnitId: teacher.organizationUnitId ?? input.fallbackOrganizationUnitId,
    status: teacher.status ?? "active",
    roles: teacher.roles?.length ? uniqueRoles(teacher.roles) : (["teacher"] as EnterpriseRole[])
  }));
}

export function normalizeClassroomGroups(input: {
  classrooms: ClassroomGroup[];
  tenantId: string;
  fallbackOrganizationUnitId?: string;
}): ClassroomGroup[] {
  return input.classrooms.map((classroom) => ({
    ...classroom,
    tenantId: classroom.tenantId ?? input.tenantId,
    organizationUnitId: classroom.organizationUnitId ?? input.fallbackOrganizationUnitId
  }));
}

export function normalizeStudentAccounts(input: {
  students: StudentAccount[];
  classrooms: ClassroomGroup[];
  tenantId: string;
  fallbackOrganizationUnitId?: string;
}): StudentAccount[] {
  const classroomUnitById = new Map(
    input.classrooms.map((classroom) => [classroom.id, classroom.organizationUnitId])
  );

  return input.students.map((student) => ({
    ...student,
    tenantId: student.tenantId ?? input.tenantId,
    organizationUnitId:
      student.organizationUnitId ??
      classroomUnitById.get(student.classroomId) ??
      input.fallbackOrganizationUnitId,
    status: student.status ?? "active"
  }));
}
