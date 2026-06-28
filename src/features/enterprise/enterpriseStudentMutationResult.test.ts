import { describe, expect, it } from "vitest";
import { enterpriseSnapshot } from "./mockEnterpriseData";
import { hydrateEnterpriseStudentMutationResult } from "./enterpriseStudentMutationResult";
import type { EnterpriseSnapshot, StudentAccount } from "./types";

function cloneSnapshot(): EnterpriseSnapshot {
  return structuredClone(enterpriseSnapshot);
}

function student(overrides: Partial<StudentAccount> = {}): StudentAccount {
  return {
    activeAssignments: 2,
    classroomId: "class_004",
    gradeLevel: "Grade 4",
    id: "student_worker_created",
    name: "New Student",
    organizationUnitId: "org_school_northview_elementary",
    status: "active",
    tenantId: enterpriseSnapshot.tenant.id,
    ...overrides
  };
}

describe("hydrate enterprise student mutation result", () => {
  it("keeps full mutation snapshots authoritative when the API returns one", () => {
    const previousSnapshot = cloneSnapshot();
    const createdStudent = student();
    const snapshot = {
      ...cloneSnapshot(),
      students: [createdStudent]
    };

    expect(
      hydrateEnterpriseStudentMutationResult(previousSnapshot, {
        snapshot,
        student: createdStudent
      }).snapshot
    ).toBe(snapshot);
  });

  it("prepends snapshot-less Worker students and increments the classroom count", () => {
    const previousSnapshot = cloneSnapshot();
    const classroomBefore = previousSnapshot.classrooms.find(
      (candidate) => candidate.id === "class_004"
    );
    const createdStudent = student();
    const hydrated = hydrateEnterpriseStudentMutationResult(previousSnapshot, {
      student: createdStudent
    });

    expect(hydrated.snapshot.students[0]).toEqual(createdStudent);
    expect(hydrated.snapshot.students).toHaveLength(previousSnapshot.students.length + 1);
    expect(hydrated.snapshot.classrooms.find((candidate) => candidate.id === "class_004")?.studentCount).toBe(
      (classroomBefore?.studentCount ?? 0) + 1
    );
    expect(hydrated.student).toEqual(createdStudent);
  });

  it("replaces existing snapshot-less Worker students without incrementing classroom count twice", () => {
    const previousSnapshot = cloneSnapshot();
    const existingStudent = previousSnapshot.students[0];
    const classroomBefore = previousSnapshot.classrooms.find(
      (candidate) => candidate.id === existingStudent.classroomId
    );
    const updatedStudent = student({
      ...existingStudent,
      activeAssignments: existingStudent.activeAssignments + 1
    });
    const hydrated = hydrateEnterpriseStudentMutationResult(previousSnapshot, {
      student: updatedStudent
    });

    expect(hydrated.snapshot.students.find((candidate) => candidate.id === updatedStudent.id)).toEqual(
      updatedStudent
    );
    expect(hydrated.snapshot.students).toHaveLength(previousSnapshot.students.length);
    expect(
      hydrated.snapshot.classrooms.find((candidate) => candidate.id === existingStudent.classroomId)
        ?.studentCount
    ).toBe(classroomBefore?.studentCount);
  });
});
