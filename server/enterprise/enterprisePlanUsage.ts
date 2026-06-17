import type {
  EnterpriseSnapshot,
  PlanUsageSnapshot,
  SeatStatus,
  StudentAccount
} from "../../src/features/enterprise/types";

function preferredSeatStatus(current: SeatStatus | undefined, next: SeatStatus): SeatStatus {
  if (current === "active" || next === "active") {
    return "active";
  }

  if (current === "invited" || next === "invited") {
    return "invited";
  }

  return next;
}

export function isBillableSeatStatus(status: SeatStatus): boolean {
  return status === "active" || status === "invited";
}

export function isActiveStudentAccount(student: Pick<StudentAccount, "status">): boolean {
  return student.status === "active";
}

export function computePlanUsage(snapshot: EnterpriseSnapshot): PlanUsageSnapshot {
  const staffSeatsByEmail = new Map<
    string,
    { status: SeatStatus; organizationUnitId?: string }
  >();
  const organizationTeacherCounts = new Map<string, number>();
  const organizationStudentCounts = new Map<string, number>();

  const addStaffSeat = (
    email: string | undefined,
    status: SeatStatus,
    organizationUnitId?: string
  ) => {
    const normalizedEmail = email?.trim().toLowerCase();

    if (!normalizedEmail || !isBillableSeatStatus(status)) {
      return;
    }

    const existingSeat = staffSeatsByEmail.get(normalizedEmail);
    staffSeatsByEmail.set(normalizedEmail, {
      status: preferredSeatStatus(existingSeat?.status, status),
      organizationUnitId: organizationUnitId || existingSeat?.organizationUnitId
    });
  };

  addStaffSeat(snapshot.user.email, "active");

  snapshot.teachers.forEach((teacher) => {
    addStaffSeat(teacher.email, teacher.status, teacher.organizationUnitId);
  });

  snapshot.invitations.forEach((invitation) => {
    if (invitation.status === "pending") {
      addStaffSeat(invitation.email, "invited", invitation.organizationUnitId);
    }
  });

  staffSeatsByEmail.forEach((seat) => {
    if (!seat.organizationUnitId) {
      return;
    }

    organizationTeacherCounts.set(
      seat.organizationUnitId,
      (organizationTeacherCounts.get(seat.organizationUnitId) ?? 0) + 1
    );
  });

  snapshot.students.filter(isActiveStudentAccount).forEach((student) => {
    if (!student.organizationUnitId) {
      return;
    }

    organizationStudentCounts.set(
      student.organizationUnitId,
      (organizationStudentCounts.get(student.organizationUnitId) ?? 0) + 1
    );
  });

  const staffSeats = Array.from(staffSeatsByEmail.values());
  const activeTeacherSeats = staffSeats.filter((seat) => seat.status === "active").length;
  const invitedTeacherSeats = staffSeats.filter((seat) => seat.status === "invited").length;

  return {
    tenantId: snapshot.tenant.id,
    plan: snapshot.tenant.plan,
    billingStatus: snapshot.tenant.billingStatus,
    teacherSeatsUsed: activeTeacherSeats + invitedTeacherSeats,
    activeTeacherSeats,
    invitedTeacherSeats,
    teacherSeatLimit: snapshot.tenant.seatLimit,
    studentsUsed: snapshot.students.filter(isActiveStudentAccount).length,
    studentLimit: snapshot.tenant.studentLimit,
    organizationUsage: snapshot.organizationUnits.map((unit) => ({
      organizationUnitId: unit.id,
      organizationUnitName: unit.name,
      teacherSeatsUsed: organizationTeacherCounts.get(unit.id) ?? 0,
      teacherSeatLimit: unit.teacherSeatLimit,
      studentsUsed: organizationStudentCounts.get(unit.id) ?? 0,
      studentLimit: unit.studentLimit
    })),
    updatedAt: new Date().toISOString()
  };
}
