import type { EnterpriseSnapshot, StudentAccount } from "./types";

export type EnterpriseStudentMutationWireResult = {
  snapshot?: EnterpriseSnapshot;
  student: StudentAccount;
};

export type EnterpriseStudentMutationResult = {
  snapshot: EnterpriseSnapshot;
  student: StudentAccount;
};

function isEnterpriseSnapshot(value: unknown): value is EnterpriseSnapshot {
  return (
    typeof value === "object" &&
    value !== null &&
    Array.isArray((value as EnterpriseSnapshot).students) &&
    typeof (value as EnterpriseSnapshot).tenant === "object" &&
    (value as EnterpriseSnapshot).tenant !== null &&
    typeof (value as EnterpriseSnapshot).user === "object" &&
    (value as EnterpriseSnapshot).user !== null
  );
}

export function hydrateEnterpriseStudentMutationResult(
  previousSnapshot: EnterpriseSnapshot,
  result: EnterpriseStudentMutationWireResult
): EnterpriseStudentMutationResult {
  if (isEnterpriseSnapshot(result.snapshot)) {
    return {
      snapshot: result.snapshot,
      student: result.student
    };
  }

  const existingIndex = previousSnapshot.students.findIndex(
    (candidate) => candidate.id === result.student.id
  );
  const students =
    existingIndex === -1
      ? [result.student, ...previousSnapshot.students]
      : previousSnapshot.students.map((candidate) =>
          candidate.id === result.student.id ? result.student : candidate
        );
  const shouldIncrementClassroom = existingIndex === -1;

  return {
    snapshot: {
      ...previousSnapshot,
      classrooms: previousSnapshot.classrooms.map((classroom) =>
        shouldIncrementClassroom && classroom.id === result.student.classroomId
          ? { ...classroom, studentCount: classroom.studentCount + 1 }
          : classroom
      ),
      students
    },
    student: result.student
  };
}
