import type { EnterpriseSnapshot, OrganizationUnit } from "./types";

export type EnterpriseOrganizationUnitMutationWireResult = {
  organizationUnit: OrganizationUnit;
  snapshot?: EnterpriseSnapshot;
};

export type EnterpriseOrganizationUnitMutationResult = {
  organizationUnit: OrganizationUnit;
  snapshot: EnterpriseSnapshot;
};

function isEnterpriseSnapshot(value: unknown): value is EnterpriseSnapshot {
  return (
    typeof value === "object" &&
    value !== null &&
    Array.isArray((value as EnterpriseSnapshot).organizationUnits) &&
    typeof (value as EnterpriseSnapshot).tenant === "object" &&
    (value as EnterpriseSnapshot).tenant !== null &&
    typeof (value as EnterpriseSnapshot).user === "object" &&
    (value as EnterpriseSnapshot).user !== null
  );
}

export function hydrateEnterpriseOrganizationUnitMutationResult(
  previousSnapshot: EnterpriseSnapshot,
  result: EnterpriseOrganizationUnitMutationWireResult
): EnterpriseOrganizationUnitMutationResult {
  if (isEnterpriseSnapshot(result.snapshot)) {
    return {
      organizationUnit: result.organizationUnit,
      snapshot: result.snapshot
    };
  }

  const existingIndex = previousSnapshot.organizationUnits.findIndex(
    (candidate) => candidate.id === result.organizationUnit.id
  );
  const organizationUnits =
    existingIndex === -1
      ? [result.organizationUnit, ...previousSnapshot.organizationUnits]
      : previousSnapshot.organizationUnits.map((candidate) =>
          candidate.id === result.organizationUnit.id ? result.organizationUnit : candidate
        );

  return {
    organizationUnit: result.organizationUnit,
    snapshot: {
      ...previousSnapshot,
      organizationUnits
    }
  };
}
