import type { ClassroomGroup, EnterpriseSnapshot } from "./types";

export type EnterpriseClassroomMutationWireResult = {
  classroom: ClassroomGroup;
  snapshot?: EnterpriseSnapshot;
};

export type EnterpriseClassroomMutationResult = {
  classroom: ClassroomGroup;
  snapshot: EnterpriseSnapshot;
};

function isEnterpriseSnapshot(value: unknown): value is EnterpriseSnapshot {
  return (
    typeof value === "object" &&
    value !== null &&
    Array.isArray((value as EnterpriseSnapshot).classrooms) &&
    typeof (value as EnterpriseSnapshot).tenant === "object" &&
    (value as EnterpriseSnapshot).tenant !== null &&
    typeof (value as EnterpriseSnapshot).user === "object" &&
    (value as EnterpriseSnapshot).user !== null
  );
}

export function hydrateEnterpriseClassroomMutationResult(
  previousSnapshot: EnterpriseSnapshot,
  result: EnterpriseClassroomMutationWireResult
): EnterpriseClassroomMutationResult {
  if (isEnterpriseSnapshot(result.snapshot)) {
    return {
      classroom: result.classroom,
      snapshot: result.snapshot
    };
  }

  const existingIndex = previousSnapshot.classrooms.findIndex(
    (candidate) => candidate.id === result.classroom.id
  );
  const classrooms =
    existingIndex === -1
      ? [result.classroom, ...previousSnapshot.classrooms]
      : previousSnapshot.classrooms.map((candidate) =>
          candidate.id === result.classroom.id ? result.classroom : candidate
        );

  return {
    classroom: result.classroom,
    snapshot: {
      ...previousSnapshot,
      classrooms
    }
  };
}
