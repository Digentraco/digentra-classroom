import { describe, expect, it } from "vitest";
import { enterpriseSnapshot } from "./mockEnterpriseData";
import { hydrateEnterpriseTeacherSeatMutationResult } from "./enterpriseTeacherSeatMutationResult";
import type { EnterpriseSnapshot, TeacherSeat } from "./types";

function cloneSnapshot(): EnterpriseSnapshot {
  return structuredClone(enterpriseSnapshot);
}

function teacher(overrides: Partial<TeacherSeat> = {}): TeacherSeat {
  return {
    email: "new.teacher@northview.edu",
    id: "teacher_worker_created",
    lastActiveAt: "2026-06-26T08:10:00.000Z",
    name: "New Teacher",
    organizationUnitId: "org_school_northview_elementary",
    resourcesCreated: 0,
    roles: ["teacher"],
    status: "invited",
    tenantId: enterpriseSnapshot.tenant.id,
    ...overrides
  };
}

describe("hydrate enterprise teacher seat mutation result", () => {
  it("keeps full mutation snapshots authoritative when the API returns one", () => {
    const previousSnapshot = cloneSnapshot();
    const createdTeacher = teacher();
    const snapshot = {
      ...cloneSnapshot(),
      teachers: [createdTeacher]
    };

    expect(
      hydrateEnterpriseTeacherSeatMutationResult(previousSnapshot, {
        snapshot,
        teacher: createdTeacher
      }).snapshot
    ).toBe(snapshot);
  });

  it("prepends newly created snapshot-less Worker teacher seats", () => {
    const previousSnapshot = cloneSnapshot();
    const createdTeacher = teacher();
    const hydrated = hydrateEnterpriseTeacherSeatMutationResult(previousSnapshot, {
      teacher: createdTeacher
    });

    expect(hydrated.snapshot.teachers[0]).toEqual(createdTeacher);
    expect(hydrated.snapshot.teachers).toHaveLength(previousSnapshot.teachers.length + 1);
    expect(hydrated.teacher).toEqual(createdTeacher);
  });

  it("replaces existing snapshot-less Worker teacher seats by id", () => {
    const previousSnapshot = cloneSnapshot();
    const existingTeacher = previousSnapshot.teachers[0];
    const updatedTeacher = teacher({
      ...existingTeacher,
      lastActiveAt: "2026-06-26T09:00:00.000Z",
      roles: ["teacher", "reviewer"]
    });
    const hydrated = hydrateEnterpriseTeacherSeatMutationResult(previousSnapshot, {
      teacher: updatedTeacher
    });

    expect(hydrated.snapshot.teachers.find((candidate) => candidate.id === updatedTeacher.id)).toEqual(
      updatedTeacher
    );
    expect(hydrated.snapshot.teachers).toHaveLength(previousSnapshot.teachers.length);
  });
});
