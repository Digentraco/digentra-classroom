import type { EnterpriseSnapshot, TeacherSeat } from "./types";

export type EnterpriseTeacherSeatMutationWireResult = {
  snapshot?: EnterpriseSnapshot;
  teacher: TeacherSeat;
};

export type EnterpriseTeacherSeatMutationResult = {
  snapshot: EnterpriseSnapshot;
  teacher: TeacherSeat;
};

function isEnterpriseSnapshot(value: unknown): value is EnterpriseSnapshot {
  return (
    typeof value === "object" &&
    value !== null &&
    Array.isArray((value as EnterpriseSnapshot).teachers) &&
    typeof (value as EnterpriseSnapshot).tenant === "object" &&
    (value as EnterpriseSnapshot).tenant !== null &&
    typeof (value as EnterpriseSnapshot).user === "object" &&
    (value as EnterpriseSnapshot).user !== null
  );
}

export function hydrateEnterpriseTeacherSeatMutationResult(
  previousSnapshot: EnterpriseSnapshot,
  result: EnterpriseTeacherSeatMutationWireResult
): EnterpriseTeacherSeatMutationResult {
  if (isEnterpriseSnapshot(result.snapshot)) {
    return {
      snapshot: result.snapshot,
      teacher: result.teacher
    };
  }

  const existingIndex = previousSnapshot.teachers.findIndex(
    (candidate) => candidate.id === result.teacher.id
  );
  const teachers =
    existingIndex === -1
      ? [result.teacher, ...previousSnapshot.teachers]
      : previousSnapshot.teachers.map((candidate) =>
          candidate.id === result.teacher.id ? result.teacher : candidate
        );

  return {
    snapshot: {
      ...previousSnapshot,
      teachers
    },
    teacher: result.teacher
  };
}
