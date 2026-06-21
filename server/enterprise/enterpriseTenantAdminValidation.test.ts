import { describe, expect, it } from "vitest";
import {
  validateCreateClassroomInput,
  validateCreateOrganizationUnitInput,
  validateCreateStudentInput,
  validateCreateTeacherSeatInput,
  validateTenantAdminActor,
  validateUpdateOrganizationUnitInput
} from "./enterpriseTenantAdminValidation";

describe("enterprise tenant-admin validation", () => {
  it("accepts bounded tenant-admin actors while preserving supplemental request context", () => {
    expect(
      validateTenantAdminActor({
        id: " admin_unit ",
        name: " Admin Unit ",
        requestId: "req_unit",
        tenantId: " tenant_unit "
      })
    ).toEqual({
      id: "admin_unit",
      name: "Admin Unit",
      requestId: "req_unit",
      tenantId: "tenant_unit"
    });
  });

  it("rejects unsafe tenant-admin actors before tenant-admin workflows run", () => {
    for (const input of [
      {
        id: "admin/unit",
        name: "Admin Unit",
        tenantId: "tenant_unit"
      },
      {
        id: "admin_unit",
        name: "Admin\u0007Unit",
        tenantId: "tenant_unit"
      },
      {
        id: "admin_unit",
        name: "Admin Unit",
        tenantId: ""
      }
    ]) {
      expect(() => validateTenantAdminActor(input)).toThrow(
        "Enterprise tenant admin actor is invalid"
      );
    }
  });

  it("accepts canonical teacher, classroom, and student creation payloads", () => {
    expect(
      validateCreateTeacherSeatInput({
        email: " TEACHER@SCHOOL.EXAMPLE ",
        name: " Teacher Unit ",
        organizationUnitId: " school_unit ",
        roles: ["teacher", "curriculum_lead"]
      })
    ).toEqual({
      email: "teacher@school.example",
      name: "Teacher Unit",
      organizationUnitId: "school_unit",
      roles: ["teacher", "curriculum_lead"]
    });

    expect(
      validateCreateClassroomInput({
        gradeLevel: " 6 ",
        name: " Science 6 ",
        organizationUnitId: " school_unit ",
        studentCount: 32,
        subjectFocus: ["science", "general"],
        teacherId: " teacher_unit "
      })
    ).toEqual({
      gradeLevel: "6",
      name: "Science 6",
      organizationUnitId: "school_unit",
      studentCount: 32,
      subjectFocus: ["science", "general"],
      teacherId: "teacher_unit"
    });

    expect(
      validateCreateStudentInput({
        classroomId: " classroom_unit ",
        gradeLevel: " 6 ",
        name: " Student Unit ",
        organizationUnitId: " school_unit "
      })
    ).toEqual({
      classroomId: "classroom_unit",
      gradeLevel: "6",
      name: "Student Unit",
      organizationUnitId: "school_unit"
    });
  });

  it("rejects spoofed or unsafe roster payloads before state access", () => {
    for (const [input, message, validate] of [
      [
        {
          email: "teacher@school.example",
          name: "Teacher Unit",
          roles: ["teacher"],
          tenantId: "tenant_spoof"
        },
        "Enterprise teacher seat creation input is invalid",
        validateCreateTeacherSeatInput
      ],
      [
        {
          email: "teacher@school.example",
          name: "Teacher Unit",
          organizationUnitId: "school/unit",
          roles: ["teacher"]
        },
        "Enterprise teacher seat creation input is invalid",
        validateCreateTeacherSeatInput
      ],
      [
        {
          gradeLevel: "6",
          name: "Science 6",
          studentCount: 5001,
          subjectFocus: ["science"],
          teacherId: "teacher_unit"
        },
        "Enterprise classroom creation input is invalid",
        validateCreateClassroomInput
      ],
      [
        {
          gradeLevel: "6",
          name: "Science 6",
          subjectFocus: ["advanced_science"],
          teacherId: "teacher_unit"
        },
        "Enterprise classroom creation input is invalid",
        validateCreateClassroomInput
      ],
      [
        {
          classroomId: "classroom/unit",
          gradeLevel: "6",
          name: "Student Unit"
        },
        "Enterprise student account creation input is invalid",
        validateCreateStudentInput
      ]
    ] as const) {
      expect(() => validate(input)).toThrow(message);
    }
  });

  it("validates organization-unit create and update payload boundaries", () => {
    expect(
      validateCreateOrganizationUnitInput({
        adminUserIds: [" admin_unit "],
        domain: " SCHOOL.EXAMPLE ",
        gradeBands: [" 6-8 "],
        name: " Northview Middle ",
        parentId: " district_unit ",
        status: "implementation",
        studentLimit: 1200,
        teacherSeatLimit: 80,
        type: "school"
      })
    ).toEqual({
      adminUserIds: ["admin_unit"],
      domain: "school.example",
      gradeBands: ["6-8"],
      name: "Northview Middle",
      parentId: "district_unit",
      status: "implementation",
      studentLimit: 1200,
      teacherSeatLimit: 80,
      type: "school"
    });

    expect(
      validateUpdateOrganizationUnitInput({
        adminUserIds: ["admin_unit"],
        domain: "school.example",
        gradeBands: ["6-8"],
        id: " school_unit ",
        name: "Northview Middle",
        status: "active",
        studentLimit: 1200,
        teacherSeatLimit: 80,
        type: "school"
      })
    ).toEqual({
      adminUserIds: ["admin_unit"],
      domain: "school.example",
      gradeBands: ["6-8"],
      id: "school_unit",
      name: "Northview Middle",
      status: "active",
      studentLimit: 1200,
      teacherSeatLimit: 80,
      type: "school"
    });

    for (const [input, message, validate] of [
      [
        {
          adminUserIds: [],
          domain: "localhost",
          gradeBands: ["6-8"],
          name: "Northview Middle",
          studentLimit: 1200,
          teacherSeatLimit: 80,
          type: "school"
        },
        "Enterprise organization unit creation input is invalid",
        validateCreateOrganizationUnitInput
      ],
      [
        {
          adminUserIds: [],
          gradeBands: ["6-8"],
          id: "school/unit",
          name: "Northview Middle",
          status: "active",
          studentLimit: 1200,
          teacherSeatLimit: 80,
          type: "school"
        },
        "Enterprise organization unit update input is invalid",
        validateUpdateOrganizationUnitInput
      ],
      [
        {
          adminUserIds: [],
          gradeBands: ["6-8"],
          id: "school_unit",
          name: "Northview Middle",
          status: "deleted",
          studentLimit: 1200,
          teacherSeatLimit: 80,
          type: "school"
        },
        "Enterprise organization unit update input is invalid",
        validateUpdateOrganizationUnitInput
      ]
    ] as const) {
      expect(() => validate(input)).toThrow(message);
    }
  });
});
