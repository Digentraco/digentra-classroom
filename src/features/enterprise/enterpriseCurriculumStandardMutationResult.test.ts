import { describe, expect, it } from "vitest";
import { enterpriseSnapshot } from "./mockEnterpriseData";
import { hydrateEnterpriseCurriculumStandardMutationResult } from "./enterpriseCurriculumStandardMutationResult";
import type { CurriculumStandard, EnterpriseSnapshot } from "./types";

function cloneSnapshot(): EnterpriseSnapshot {
  return structuredClone(enterpriseSnapshot);
}

function standard(overrides: Partial<CurriculumStandard> = {}): CurriculumStandard {
  return {
    code: "SCI.4.WEATHER.2",
    description: "Students explain local weather patterns.",
    gradeBand: "Grade 4",
    id: "std_worker_created",
    strand: "Earth systems",
    subject: "science",
    tenantId: enterpriseSnapshot.tenant.id,
    ...overrides
  };
}

describe("hydrate enterprise curriculum standard mutation result", () => {
  it("keeps full mutation snapshots authoritative when the API returns one", () => {
    const previousSnapshot = cloneSnapshot();
    const createdStandard = standard();
    const snapshot = {
      ...cloneSnapshot(),
      curriculumStandards: [createdStandard]
    };

    expect(
      hydrateEnterpriseCurriculumStandardMutationResult(previousSnapshot, {
        snapshot,
        standard: createdStandard
      }).snapshot
    ).toBe(snapshot);
  });

  it("prepends newly created snapshot-less Worker curriculum standards", () => {
    const previousSnapshot = cloneSnapshot();
    const createdStandard = standard();
    const hydrated = hydrateEnterpriseCurriculumStandardMutationResult(previousSnapshot, {
      standard: createdStandard
    });

    expect(hydrated.snapshot.curriculumStandards[0]).toEqual(createdStandard);
    expect(hydrated.snapshot.curriculumStandards).toHaveLength(
      previousSnapshot.curriculumStandards.length + 1
    );
    expect(hydrated.standard).toEqual(createdStandard);
  });

  it("replaces existing snapshot-less Worker curriculum standards by id", () => {
    const previousSnapshot = cloneSnapshot();
    const existingStandard = previousSnapshot.curriculumStandards[0];
    const updatedStandard = standard({
      ...existingStandard,
      description: `${existingStandard.description} Updated`
    });
    const hydrated = hydrateEnterpriseCurriculumStandardMutationResult(previousSnapshot, {
      standard: updatedStandard
    });

    expect(
      hydrated.snapshot.curriculumStandards.find(
        (candidate) => candidate.id === updatedStandard.id
      )
    ).toEqual(updatedStandard);
    expect(hydrated.snapshot.curriculumStandards).toHaveLength(
      previousSnapshot.curriculumStandards.length
    );
  });
});
