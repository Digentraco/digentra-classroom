import { describe, expect, it } from "vitest";
import { enterpriseSnapshot } from "./mockEnterpriseData";
import { hydrateEnterpriseAssignmentRubricMutationResult } from "./enterpriseAssignmentRubricMutationResult";
import type { AssignmentRubric, EnterpriseSnapshot } from "./types";

const now = "2026-06-25T20:00:00.000Z";

function cloneSnapshot(): EnterpriseSnapshot {
  return structuredClone(enterpriseSnapshot);
}

function rubric(overrides: Partial<AssignmentRubric> = {}): AssignmentRubric {
  return {
    assignmentId: "assign_001",
    createdAt: "2026-06-20T09:00:00.000Z",
    criteria: [
      {
        description: "Explains the evidence clearly.",
        id: "criterion_evidence",
        label: "Evidence",
        maxScore: 4,
        standardIds: ["std_sci_4_earth_01"]
      }
    ],
    id: "rubric_assign_001",
    standardIds: ["std_sci_4_earth_01"],
    tenantId: enterpriseSnapshot.tenant.id,
    title: "Updated rubric",
    updatedAt: now,
    ...overrides
  };
}

describe("hydrate enterprise assignment rubric mutation result", () => {
  it("keeps full mutation snapshots authoritative when the API returns one", () => {
    const previousSnapshot = cloneSnapshot();
    const updatedRubric = rubric();
    const snapshot = {
      ...cloneSnapshot(),
      assignments: [
        {
          ...previousSnapshot.assignments[0],
          rubric: updatedRubric
        }
      ]
    };

    expect(
      hydrateEnterpriseAssignmentRubricMutationResult(previousSnapshot, {
        assignmentId: "assign_001",
        rubric: updatedRubric,
        snapshot,
        standardIds: updatedRubric.standardIds
      }).snapshot
    ).toBe(snapshot);
  });

  it("hydrates snapshot-less Worker assignment rubric results onto the existing assignment", () => {
    const previousSnapshot = cloneSnapshot();
    const updatedRubric = rubric({
      standardIds: ["std_sci_4_earth_01", "std_sci_4_vocab_02"]
    });
    const hydrated = hydrateEnterpriseAssignmentRubricMutationResult(previousSnapshot, {
      assignmentId: "assign_001",
      rubric: updatedRubric,
      standardIds: updatedRubric.standardIds
    });
    const assignment = hydrated.snapshot.assignments.find((candidate) => candidate.id === "assign_001");

    expect(assignment?.rubric).toEqual(updatedRubric);
    expect(assignment?.standardIds).toEqual(["std_sci_4_earth_01", "std_sci_4_vocab_02"]);
    expect(hydrated.rubric).toEqual(updatedRubric);
  });

  it("fails closed when a snapshot-less Worker result targets a missing assignment", () => {
    expect(() =>
      hydrateEnterpriseAssignmentRubricMutationResult(cloneSnapshot(), {
        assignmentId: "missing_assignment",
        rubric: rubric({ assignmentId: "missing_assignment" }),
        standardIds: ["std_sci_4_earth_01"]
      })
    ).toThrow("Assignment rubric mutation cannot hydrate a missing assignment.");
  });

  it("rejects malformed or secret-bearing Worker assignment rubric payloads", () => {
    const previousSnapshot = cloneSnapshot();

    expect(() =>
      hydrateEnterpriseAssignmentRubricMutationResult(previousSnapshot, {
        assignmentId: "assign_001",
        rubric: {
          ...rubric(),
          connectionString: "postgres://secret"
        } as never,
        standardIds: ["std_sci_4_earth_01"]
      })
    ).toThrow("Invalid enterprise assignment rubric mutation result.");

    expect(() =>
      hydrateEnterpriseAssignmentRubricMutationResult(previousSnapshot, {
        assignmentId: "assign_001",
        rubric: {
          ...rubric(),
          criteria: [
            {
              ...rubric().criteria[0],
              sessionToken: "dst1.secret"
            }
          ]
        } as never,
        standardIds: ["std_sci_4_earth_01"]
      })
    ).toThrow("Invalid enterprise assignment rubric mutation result.");

    expect(() =>
      hydrateEnterpriseAssignmentRubricMutationResult(previousSnapshot, {
        assignmentId: "assign_999",
        rubric: rubric(),
        standardIds: ["std_sci_4_earth_01"]
      })
    ).toThrow("Invalid enterprise assignment rubric mutation result.");
  });
});
