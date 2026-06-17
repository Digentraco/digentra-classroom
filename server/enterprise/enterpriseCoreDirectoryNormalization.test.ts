import { describe, expect, it } from "vitest";
import type {
  ClassroomGroup,
  StudentAccount,
  TeacherSeat
} from "../../src/features/enterprise/types";
import {
  normalizeClassroomGroups,
  normalizeStudentAccounts,
  normalizeTeacherSeats
} from "./enterpriseCoreDirectoryNormalization";

function teacher(overrides: Partial<TeacherSeat> = {}): TeacherSeat {
  return {
    email: "teacher@school.example",
    id: "teacher_unit",
    lastActiveAt: "2026-06-01T00:00:00.000Z",
    name: "Teacher Unit",
    resourcesCreated: 0,
    roles: ["teacher", "teacher"],
    status: undefined as unknown as TeacherSeat["status"],
    tenantId: undefined,
    ...overrides
  };
}

function classroom(overrides: Partial<ClassroomGroup> = {}): ClassroomGroup {
  return {
    gradeLevel: "Grade 4",
    id: "classroom_unit",
    name: "Grade 4 Science",
    organizationUnitId: undefined,
    studentCount: 24,
    subjectFocus: ["science"],
    teacherId: "teacher_unit",
    tenantId: undefined,
    ...overrides
  };
}

function student(overrides: Partial<StudentAccount> = {}): StudentAccount {
  return {
    activeAssignments: 0,
    classroomId: "classroom_unit",
    gradeLevel: "Grade 4",
    id: "student_unit",
    name: "Student Unit",
    organizationUnitId: undefined,
    status: undefined as unknown as StudentAccount["status"],
    tenantId: undefined,
    ...overrides
  };
}

describe("enterprise core directory normalization", () => {
  it("normalizes teacher tenant, organization, status, and duplicate roles", () => {
    const [normalized] = normalizeTeacherSeats({
      fallbackOrganizationUnitId: "school_unit",
      teachers: [teacher()],
      tenantId: "tenant_unit"
    });

    expect(normalized).toMatchObject({
      organizationUnitId: "school_unit",
      roles: ["teacher"],
      status: "active",
      tenantId: "tenant_unit"
    });
  });

  it("normalizes classroom tenant and fallback organization", () => {
    const [normalized] = normalizeClassroomGroups({
      classrooms: [classroom()],
      fallbackOrganizationUnitId: "school_unit",
      tenantId: "tenant_unit"
    });

    expect(normalized).toMatchObject({
      organizationUnitId: "school_unit",
      tenantId: "tenant_unit"
    });
  });

  it("uses classroom organization before global fallback for students", () => {
    const [normalized] = normalizeStudentAccounts({
      classrooms: [
        classroom({
          organizationUnitId: "classroom_unit_org"
        })
      ],
      fallbackOrganizationUnitId: "school_unit",
      students: [student()],
      tenantId: "tenant_unit"
    });

    expect(normalized).toMatchObject({
      organizationUnitId: "classroom_unit_org",
      status: "active",
      tenantId: "tenant_unit"
    });
  });

  it("preserves explicit student organization when present", () => {
    const [normalized] = normalizeStudentAccounts({
      classrooms: [classroom({ organizationUnitId: "classroom_unit_org" })],
      fallbackOrganizationUnitId: "school_unit",
      students: [
        student({
          organizationUnitId: "explicit_unit"
        })
      ],
      tenantId: "tenant_unit"
    });

    expect(normalized.organizationUnitId).toBe("explicit_unit");
  });
});
