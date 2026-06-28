import { describe, expect, it } from "vitest";
import { enterpriseSnapshot } from "./mockEnterpriseData";
import { hydrateEnterpriseClassroomMutationResult } from "./enterpriseClassroomMutationResult";
import type { ClassroomGroup, EnterpriseSnapshot } from "./types";

function cloneSnapshot(): EnterpriseSnapshot {
  return structuredClone(enterpriseSnapshot);
}

function classroom(overrides: Partial<ClassroomGroup> = {}): ClassroomGroup {
  return {
    gradeLevel: "Grade 4",
    id: "class_worker_created",
    name: "New Classroom",
    organizationUnitId: "org_school_northview_elementary",
    studentCount: 0,
    subjectFocus: ["science"],
    teacherId: "teacher_northview_001",
    tenantId: enterpriseSnapshot.tenant.id,
    ...overrides
  };
}

describe("hydrate enterprise classroom mutation result", () => {
  it("keeps full mutation snapshots authoritative when the API returns one", () => {
    const previousSnapshot = cloneSnapshot();
    const createdClassroom = classroom();
    const snapshot = {
      ...cloneSnapshot(),
      classrooms: [createdClassroom]
    };

    expect(
      hydrateEnterpriseClassroomMutationResult(previousSnapshot, {
        classroom: createdClassroom,
        snapshot
      }).snapshot
    ).toBe(snapshot);
  });

  it("prepends newly created snapshot-less Worker classrooms", () => {
    const previousSnapshot = cloneSnapshot();
    const createdClassroom = classroom();
    const hydrated = hydrateEnterpriseClassroomMutationResult(previousSnapshot, {
      classroom: createdClassroom
    });

    expect(hydrated.snapshot.classrooms[0]).toEqual(createdClassroom);
    expect(hydrated.snapshot.classrooms).toHaveLength(previousSnapshot.classrooms.length + 1);
    expect(hydrated.classroom).toEqual(createdClassroom);
  });

  it("replaces existing snapshot-less Worker classrooms by id", () => {
    const previousSnapshot = cloneSnapshot();
    const existingClassroom = previousSnapshot.classrooms[0];
    const updatedClassroom = classroom({
      ...existingClassroom,
      name: `${existingClassroom.name} Updated`,
      studentCount: existingClassroom.studentCount + 2
    });
    const hydrated = hydrateEnterpriseClassroomMutationResult(previousSnapshot, {
      classroom: updatedClassroom
    });

    expect(
      hydrated.snapshot.classrooms.find((candidate) => candidate.id === updatedClassroom.id)
    ).toEqual(updatedClassroom);
    expect(hydrated.snapshot.classrooms).toHaveLength(previousSnapshot.classrooms.length);
  });
});
