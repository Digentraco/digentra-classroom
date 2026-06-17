import { describe, expect, it } from "vitest";
import { enterpriseSnapshot } from "../../src/features/enterprise/mockEnterpriseData";
import type { EnterpriseSnapshot } from "../../src/features/enterprise/types";
import {
  computePlanUsage,
  isActiveStudentAccount,
  isBillableSeatStatus
} from "./enterprisePlanUsage";

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function testSnapshot(): EnterpriseSnapshot {
  const organizationUnit = {
    ...enterpriseSnapshot.organizationUnits[0],
    id: "school_unit",
    name: "Northview Unit",
    teacherSeatLimit: 10,
    studentLimit: 50
  };

  return {
    ...clone(enterpriseSnapshot),
    invitations: [
      {
        createdAt: "2026-06-14T00:00:00.000Z",
        email: " invited@school.example ",
        expiresAt: "2026-07-14T00:00:00.000Z",
        id: "invite_billable",
        invitedById: "user_owner",
        invitedByName: "Owner",
        organizationUnitId: "school_unit",
        roles: ["teacher"],
        status: "pending",
        tenantId: "tenant_unit",
        tokenPreview: "inv..."
      },
      {
        createdAt: "2026-06-14T00:00:00.000Z",
        email: "active@school.example",
        expiresAt: "2026-07-14T00:00:00.000Z",
        id: "invite_duplicate_active",
        invitedById: "user_owner",
        invitedByName: "Owner",
        organizationUnitId: "school_unit",
        roles: ["teacher"],
        status: "pending",
        tenantId: "tenant_unit",
        tokenPreview: "dup..."
      }
    ],
    organizationUnits: [organizationUnit],
    students: [
      {
        activeAssignments: 0,
        classroomId: "class_unit",
        gradeLevel: "Grade 4",
        id: "student_active",
        name: "Active Student",
        organizationUnitId: "school_unit",
        status: "active",
        tenantId: "tenant_unit"
      },
      {
        activeAssignments: 0,
        classroomId: "class_unit",
        gradeLevel: "Grade 4",
        id: "student_inactive",
        name: "Inactive Student",
        organizationUnitId: "school_unit",
        status: "deprovisioned",
        tenantId: "tenant_unit"
      }
    ],
    teachers: [
      {
        email: "active@school.example",
        id: "teacher_active",
        lastActiveAt: "2026-06-14T00:00:00.000Z",
        name: "Active Teacher",
        organizationUnitId: "school_unit",
        resourcesCreated: 0,
        roles: ["teacher"],
        status: "active",
        tenantId: "tenant_unit"
      },
      {
        email: "deprovisioned@school.example",
        id: "teacher_deprovisioned",
        lastActiveAt: "2026-06-14T00:00:00.000Z",
        name: "Deprovisioned Teacher",
        organizationUnitId: "school_unit",
        resourcesCreated: 0,
        roles: ["teacher"],
        status: "deprovisioned",
        tenantId: "tenant_unit"
      }
    ],
    tenant: {
      ...enterpriseSnapshot.tenant,
      id: "tenant_unit",
      seatLimit: 20,
      studentLimit: 100
    },
    user: {
      ...enterpriseSnapshot.user,
      email: "owner@school.example"
    }
  };
}

describe("enterprise plan usage", () => {
  it("counts active and invited staff seats once per email", () => {
    const usage = computePlanUsage(testSnapshot());

    expect(usage).toMatchObject({
      tenantId: "tenant_unit",
      teacherSeatsUsed: 3,
      activeTeacherSeats: 2,
      invitedTeacherSeats: 1,
      teacherSeatLimit: 20,
      studentsUsed: 1,
      studentLimit: 100
    });
    expect(usage.organizationUsage).toEqual([
      expect.objectContaining({
        organizationUnitId: "school_unit",
        organizationUnitName: "Northview Unit",
        teacherSeatsUsed: 2,
        teacherSeatLimit: 10,
        studentsUsed: 1,
        studentLimit: 50
      })
    ]);
  });

  it("exposes billable seat and active student predicates", () => {
    expect(isBillableSeatStatus("active")).toBe(true);
    expect(isBillableSeatStatus("invited")).toBe(true);
    expect(isBillableSeatStatus("deprovisioned")).toBe(false);
    expect(isActiveStudentAccount({ status: "active" })).toBe(true);
    expect(isActiveStudentAccount({ status: "deprovisioned" })).toBe(false);
  });
});
