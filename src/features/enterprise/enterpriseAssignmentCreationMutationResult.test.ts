import { describe, expect, it } from "vitest";
import { enterpriseSnapshot } from "./mockEnterpriseData";
import { hydrateEnterpriseAssignmentCreationMutationResult } from "./enterpriseAssignmentCreationMutationResult";
import type { Assignment, EnterpriseSnapshot } from "./types";

function cloneSnapshot(): EnterpriseSnapshot {
  return structuredClone(enterpriseSnapshot);
}

function createdAssignment(overrides: Partial<Assignment> = {}): Assignment {
  const snapshot = cloneSnapshot();
  const base = snapshot.assignments[0];
  const classroom = snapshot.classrooms[0];

  if (!base || !classroom) {
    throw new Error("Fixture assignment or classroom missing.");
  }

  return {
    ...base,
    approvalId: "approval_direct_assignment_001",
    approvalStatus: "approved",
    classroomId: classroom.id,
    deliveryStatus: "ready",
    id: "assign_direct_001",
    lmsSyncStatus: "not_synced",
    organizationUnitId: classroom.organizationUnitId,
    policyDecisionId: "policy_decision_assignment_create_001",
    status: "assigned",
    studentCompletionRate: 0,
    studentVisible: false,
    tenantId: snapshot.tenant.id,
    title: "Direct Ecosystem Field Assignment",
    ...overrides
  };
}

describe("hydrate enterprise assignment creation mutation result", () => {
  it("keeps full mutation snapshots authoritative when the API returns one", () => {
    const previousSnapshot = cloneSnapshot();
    const assignment = createdAssignment();
    const snapshot = {
      ...cloneSnapshot(),
      assignments: [assignment]
    };

    expect(
      hydrateEnterpriseAssignmentCreationMutationResult(previousSnapshot, {
        assignment,
        blockers: [],
        snapshot,
        status: "created",
        warnings: []
      }).snapshot
    ).toBe(snapshot);
  });

  it("hydrates snapshot-less Worker assignment creation results onto the classroom snapshot", () => {
    const previousSnapshot = cloneSnapshot();
    const assignment = createdAssignment();
    const hydrated = hydrateEnterpriseAssignmentCreationMutationResult(previousSnapshot, {
      assignment,
      blockers: [],
      status: "created",
      warnings: ["LMS is not connected or synced."]
    });

    expect(hydrated.assignment).toEqual(assignment);
    expect(hydrated.snapshot.assignments[0]).toEqual(assignment);
    expect(hydrated.snapshot.assignments.filter((candidate) =>
      candidate.id === assignment.id
    )).toHaveLength(1);
    expect(hydrated.status).toBe("created");
    expect(hydrated.warnings).toEqual(["LMS is not connected or synced."]);
  });

  it("fails closed for cross-tenant, missing-classroom, or cross-organization assignments", () => {
    expect(() =>
      hydrateEnterpriseAssignmentCreationMutationResult(cloneSnapshot(), {
        assignment: createdAssignment({ tenantId: "tenant_other" }),
        blockers: [],
        status: "created",
        warnings: []
      })
    ).toThrow("Assignment creation mutation cannot hydrate a cross-tenant assignment.");

    expect(() =>
      hydrateEnterpriseAssignmentCreationMutationResult(cloneSnapshot(), {
        assignment: createdAssignment({ classroomId: "classroom_missing" }),
        blockers: [],
        status: "created",
        warnings: []
      })
    ).toThrow("Assignment creation mutation cannot hydrate a missing classroom.");

    expect(() =>
      hydrateEnterpriseAssignmentCreationMutationResult(cloneSnapshot(), {
        assignment: createdAssignment({ organizationUnitId: "org_other" }),
        blockers: [],
        status: "created",
        warnings: []
      })
    ).toThrow("Assignment creation mutation cannot hydrate a cross-organization assignment.");
  });

  it("rejects malformed or secret-bearing Worker assignment creation payloads", () => {
    const assignment = createdAssignment();

    expect(() =>
      hydrateEnterpriseAssignmentCreationMutationResult(cloneSnapshot(), {
        assignment: {
          ...assignment,
          sessionToken: "dst1.secret"
        } as never,
        blockers: [],
        status: "created",
        warnings: []
      })
    ).toThrow("Invalid enterprise assignment creation mutation result.");

    expect(() =>
      hydrateEnterpriseAssignmentCreationMutationResult(cloneSnapshot(), {
        assignment: {
          ...assignment,
          deliveryReadiness: {
            ...assignment.deliveryReadiness,
            webhookSecret: "secret"
          }
        } as never,
        blockers: [],
        status: "created",
        warnings: []
      })
    ).toThrow("Invalid enterprise assignment creation mutation result.");

    expect(() =>
      hydrateEnterpriseAssignmentCreationMutationResult(cloneSnapshot(), {
        assignment,
        blockers: ["approval required"],
        status: "created",
        warnings: []
      })
    ).toThrow("Invalid enterprise assignment creation mutation result.");
  });
});
