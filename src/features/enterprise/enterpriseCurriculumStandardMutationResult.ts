import type { CurriculumStandard, EnterpriseSnapshot } from "./types";

export type EnterpriseCurriculumStandardMutationWireResult = {
  snapshot?: EnterpriseSnapshot;
  standard: CurriculumStandard;
};

export type EnterpriseCurriculumStandardMutationResult = {
  snapshot: EnterpriseSnapshot;
  standard: CurriculumStandard;
};

function isEnterpriseSnapshot(value: unknown): value is EnterpriseSnapshot {
  return (
    typeof value === "object" &&
    value !== null &&
    Array.isArray((value as EnterpriseSnapshot).curriculumStandards) &&
    typeof (value as EnterpriseSnapshot).tenant === "object" &&
    (value as EnterpriseSnapshot).tenant !== null &&
    typeof (value as EnterpriseSnapshot).user === "object" &&
    (value as EnterpriseSnapshot).user !== null
  );
}

export function hydrateEnterpriseCurriculumStandardMutationResult(
  previousSnapshot: EnterpriseSnapshot,
  result: EnterpriseCurriculumStandardMutationWireResult
): EnterpriseCurriculumStandardMutationResult {
  if (isEnterpriseSnapshot(result.snapshot)) {
    return {
      snapshot: result.snapshot,
      standard: result.standard
    };
  }

  const existingIndex = previousSnapshot.curriculumStandards.findIndex(
    (candidate) => candidate.id === result.standard.id
  );
  const curriculumStandards =
    existingIndex === -1
      ? [result.standard, ...previousSnapshot.curriculumStandards]
      : previousSnapshot.curriculumStandards.map((candidate) =>
          candidate.id === result.standard.id ? result.standard : candidate
        );

  return {
    snapshot: {
      ...previousSnapshot,
      curriculumStandards
    },
    standard: result.standard
  };
}
