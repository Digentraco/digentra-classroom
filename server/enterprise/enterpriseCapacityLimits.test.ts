import { describe, expect, it } from "vitest";
import type {
  PlanUsageSnapshot,
  UpdateTenantPlanInput
} from "../../src/features/enterprise/types";
import {
  organizationPlanCapacityViolation,
  organizationUsageFor,
  staffSeatCapacityViolation,
  studentCapacityViolation,
  tenantPlanCapacityViolation
} from "./enterpriseCapacityLimits";

function usage(overrides: Partial<PlanUsageSnapshot> = {}): PlanUsageSnapshot {
  return {
    activeTeacherSeats: 8,
    billingStatus: "active",
    invitedTeacherSeats: 1,
    organizationUsage: [
      {
        organizationUnitId: "school_unit",
        organizationUnitName: "Northview School",
        studentLimit: 50,
        studentsUsed: 45,
        teacherSeatLimit: 10,
        teacherSeatsUsed: 9
      }
    ],
    plan: "school",
    studentLimit: 100,
    studentsUsed: 90,
    teacherSeatLimit: 12,
    teacherSeatsUsed: 9,
    tenantId: "tenant_unit",
    updatedAt: "2026-06-15T12:00:00.000Z",
    ...overrides
  };
}

function tenantPlan(overrides: Partial<UpdateTenantPlanInput> = {}): UpdateTenantPlanInput {
  return {
    billingEmail: "billing@school.example",
    billingStatus: "active",
    plan: "school",
    renewalAt: "2027-06-15T00:00:00.000Z",
    seatLimit: 12,
    studentLimit: 100,
    ...overrides
  };
}

describe("enterprise capacity limits", () => {
  it("finds organization usage only when an organization id is provided", () => {
    expect(organizationUsageFor(usage(), "school_unit")?.organizationUnitName).toBe("Northview School");
    expect(organizationUsageFor(usage())).toBeUndefined();
    expect(organizationUsageFor(usage(), "missing_unit")).toBeUndefined();
  });

  it("prioritizes tenant staff seat violations before organization violations", () => {
    const violation = staffSeatCapacityViolation({
      organizationUnitId: "school_unit",
      projectedAdditionalSeats: 4,
      tenantName: "Northview District",
      usage: usage()
    });

    expect(violation).toMatchObject({
      currentValue: 13,
      limitValue: 12,
      metric: "teacher_seats"
    });
    expect(violation?.organizationUnitId).toBeUndefined();
  });

  it("detects organization staff seat violations when tenant capacity remains available", () => {
    const violation = staffSeatCapacityViolation({
      organizationUnitId: "school_unit",
      projectedAdditionalSeats: 2,
      tenantName: "Northview District",
      usage: usage({
        teacherSeatLimit: 20
      })
    });

    expect(violation).toMatchObject({
      currentValue: 11,
      limitValue: 10,
      metric: "organization_teacher_seats",
      organizationUnitId: "school_unit"
    });
  });

  it("detects student tenant and organization capacity violations", () => {
    expect(
      studentCapacityViolation({
        organizationUnitId: "school_unit",
        projectedAdditionalStudents: 15,
        tenantName: "Northview District",
        usage: usage()
      })
    ).toMatchObject({
      currentValue: 105,
      limitValue: 100,
      metric: "students"
    });

    expect(
      studentCapacityViolation({
        organizationUnitId: "school_unit",
        projectedAdditionalStudents: 6,
        tenantName: "Northview District",
        usage: usage({
          studentLimit: 200
        })
      })
    ).toMatchObject({
      currentValue: 51,
      limitValue: 50,
      metric: "organization_students",
      organizationUnitId: "school_unit"
    });
  });

  it("blocks tenant plan updates below current usage", () => {
    expect(tenantPlanCapacityViolation(usage(), tenantPlan({ seatLimit: 8 }))).toMatchObject({
      currentValue: 9,
      limitValue: 8,
      metric: "teacher_seats"
    });
    expect(tenantPlanCapacityViolation(usage(), tenantPlan({ studentLimit: 80 }))).toMatchObject({
      currentValue: 90,
      limitValue: 80,
      metric: "students"
    });
  });

  it("blocks organization plan updates below current usage", () => {
    expect(
      organizationPlanCapacityViolation({
        organizationUnitId: "school_unit",
        studentLimit: 50,
        teacherSeatLimit: 8,
        usage: usage()
      })
    ).toMatchObject({
      currentValue: 9,
      limitValue: 8,
      metric: "organization_teacher_seats"
    });

    expect(
      organizationPlanCapacityViolation({
        organizationUnitId: "school_unit",
        studentLimit: 40,
        teacherSeatLimit: 10,
        usage: usage()
      })
    ).toMatchObject({
      currentValue: 45,
      limitValue: 40,
      metric: "organization_students"
    });
  });
});
