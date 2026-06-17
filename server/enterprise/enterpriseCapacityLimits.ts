import type {
  PlanLimitMetric,
  PlanUsageSnapshot,
  UpdateTenantPlanInput
} from "../../src/features/enterprise/types";

export interface PlanCapacityViolation {
  metric: PlanLimitMetric;
  message: string;
  currentValue: number;
  limitValue: number;
  organizationUnitId?: string;
}

export function organizationUsageFor(
  usage: PlanUsageSnapshot,
  organizationUnitId?: string
) {
  if (!organizationUnitId) {
    return undefined;
  }

  return usage.organizationUsage.find(
    (item) => item.organizationUnitId === organizationUnitId
  );
}

export function staffSeatCapacityViolation(input: {
  tenantName: string;
  usage: PlanUsageSnapshot;
  projectedAdditionalSeats: number;
  organizationUnitId?: string;
}): PlanCapacityViolation | undefined {
  if (input.projectedAdditionalSeats <= 0) {
    return undefined;
  }

  const projectedTenantSeats = input.usage.teacherSeatsUsed + input.projectedAdditionalSeats;

  if (projectedTenantSeats > input.usage.teacherSeatLimit) {
    return {
      metric: "teacher_seats",
      message: `Teacher seat limit reached for ${input.tenantName}. Increase the tenant seat limit before inviting more staff.`,
      currentValue: projectedTenantSeats,
      limitValue: input.usage.teacherSeatLimit
    };
  }

  const organizationUsage = organizationUsageFor(input.usage, input.organizationUnitId);

  if (!organizationUsage) {
    return undefined;
  }

  const projectedOrganizationSeats =
    organizationUsage.teacherSeatsUsed + input.projectedAdditionalSeats;

  if (projectedOrganizationSeats > organizationUsage.teacherSeatLimit) {
    return {
      metric: "organization_teacher_seats",
      message: `Teacher seat limit reached for ${organizationUsage.organizationUnitName}. Increase the organization seat limit before inviting more staff.`,
      currentValue: projectedOrganizationSeats,
      limitValue: organizationUsage.teacherSeatLimit,
      organizationUnitId: input.organizationUnitId
    };
  }

  return undefined;
}

export function studentCapacityViolation(input: {
  tenantName: string;
  usage: PlanUsageSnapshot;
  projectedAdditionalStudents: number;
  organizationUnitId?: string;
}): PlanCapacityViolation | undefined {
  if (input.projectedAdditionalStudents <= 0) {
    return undefined;
  }

  const projectedTenantStudents = input.usage.studentsUsed + input.projectedAdditionalStudents;

  if (projectedTenantStudents > input.usage.studentLimit) {
    return {
      metric: "students",
      message: `Student capacity reached for ${input.tenantName}. Increase the tenant student limit before adding more students.`,
      currentValue: projectedTenantStudents,
      limitValue: input.usage.studentLimit
    };
  }

  const organizationUsage = organizationUsageFor(input.usage, input.organizationUnitId);

  if (!organizationUsage) {
    return undefined;
  }

  const projectedOrganizationStudents =
    organizationUsage.studentsUsed + input.projectedAdditionalStudents;

  if (projectedOrganizationStudents > organizationUsage.studentLimit) {
    return {
      metric: "organization_students",
      message: `Student capacity reached for ${organizationUsage.organizationUnitName}. Increase the organization student limit before adding more students.`,
      currentValue: projectedOrganizationStudents,
      limitValue: organizationUsage.studentLimit,
      organizationUnitId: input.organizationUnitId
    };
  }

  return undefined;
}

export function tenantPlanCapacityViolation(
  usage: PlanUsageSnapshot,
  input: UpdateTenantPlanInput
): PlanCapacityViolation | undefined {
  if (input.seatLimit < usage.teacherSeatsUsed) {
    return {
      metric: "teacher_seats",
      message: `Seat limit cannot be set below current usage (${usage.teacherSeatsUsed}).`,
      currentValue: usage.teacherSeatsUsed,
      limitValue: input.seatLimit
    };
  }

  if (input.studentLimit < usage.studentsUsed) {
    return {
      metric: "students",
      message: `Student limit cannot be set below current usage (${usage.studentsUsed}).`,
      currentValue: usage.studentsUsed,
      limitValue: input.studentLimit
    };
  }

  return undefined;
}

export function organizationPlanCapacityViolation(input: {
  usage: PlanUsageSnapshot;
  organizationUnitId: string;
  teacherSeatLimit: number;
  studentLimit: number;
}): PlanCapacityViolation | undefined {
  const organizationUsage = organizationUsageFor(input.usage, input.organizationUnitId);

  if (!organizationUsage) {
    return undefined;
  }

  if (input.teacherSeatLimit < organizationUsage.teacherSeatsUsed) {
    return {
      metric: "organization_teacher_seats",
      message: `Organization seat limit cannot be set below current usage (${organizationUsage.teacherSeatsUsed}).`,
      currentValue: organizationUsage.teacherSeatsUsed,
      limitValue: input.teacherSeatLimit,
      organizationUnitId: input.organizationUnitId
    };
  }

  if (input.studentLimit < organizationUsage.studentsUsed) {
    return {
      metric: "organization_students",
      message: `Organization student limit cannot be set below current usage (${organizationUsage.studentsUsed}).`,
      currentValue: organizationUsage.studentsUsed,
      limitValue: input.studentLimit,
      organizationUnitId: input.organizationUnitId
    };
  }

  return undefined;
}
