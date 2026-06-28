import { describe, expect, it } from "vitest";
import { enterpriseSnapshot } from "./mockEnterpriseData";
import { hydrateEnterpriseOrganizationUnitMutationResult } from "./enterpriseOrganizationUnitMutationResult";
import type { EnterpriseSnapshot } from "./types";

function cloneSnapshot(): EnterpriseSnapshot {
  return structuredClone(enterpriseSnapshot);
}

describe("hydrate enterprise organization unit mutation result", () => {
  it("keeps full mutation snapshots authoritative when the API returns one", () => {
    const previousSnapshot = cloneSnapshot();
    const organizationUnit = {
      ...previousSnapshot.organizationUnits[0],
      name: "Northview Elementary"
    };
    const snapshot = {
      ...cloneSnapshot(),
      organizationUnits: [organizationUnit]
    };

    expect(
      hydrateEnterpriseOrganizationUnitMutationResult(previousSnapshot, {
        organizationUnit,
        snapshot
      }).snapshot
    ).toBe(snapshot);
  });

  it("hydrates snapshot-less Worker organization unit mutation results from the previous snapshot", () => {
    const previousSnapshot = cloneSnapshot();
    const existingOrganizationUnit = previousSnapshot.organizationUnits[0];
    const organizationUnit = {
      ...existingOrganizationUnit,
      domain: "elementary.northview.edu",
      name: "Northview Elementary School",
      status: "active" as const,
      updatedAt: "2026-06-25T11:00:00.000Z"
    };

    const hydrated = hydrateEnterpriseOrganizationUnitMutationResult(previousSnapshot, {
      organizationUnit
    });

    expect(
      hydrated.snapshot.organizationUnits.find((candidate) => candidate.id === organizationUnit.id)
    ).toEqual(organizationUnit);
    expect(hydrated.organizationUnit).toEqual(organizationUnit);
  });

  it("prepends newly created snapshot-less Worker organization units", () => {
    const previousSnapshot = cloneSnapshot();
    const organizationUnit = {
      ...previousSnapshot.organizationUnits[0],
      id: "org_created_worker",
      name: "Worker Created School",
      parentId: previousSnapshot.organizationUnits[0]?.id,
      updatedAt: "2026-06-28T08:30:00.000Z"
    };

    const hydrated = hydrateEnterpriseOrganizationUnitMutationResult(previousSnapshot, {
      organizationUnit
    });

    expect(hydrated.snapshot.organizationUnits[0]).toEqual(organizationUnit);
    expect(hydrated.snapshot.organizationUnits).toHaveLength(
      previousSnapshot.organizationUnits.length + 1
    );
  });
});
