import { describe, expect, it } from "vitest";
import { enterpriseSnapshot } from "./mockEnterpriseData";
import { hydrateEnterpriseAssignmentDeliveryMutationResult } from "./enterpriseAssignmentDeliveryMutationResult";
import type { Assignment, EnterpriseSnapshot } from "./types";

const now = "2026-06-26T10:30:00.000Z";

function cloneSnapshot(): EnterpriseSnapshot {
  return structuredClone(enterpriseSnapshot);
}

function deliveredAssignment(overrides: Partial<Assignment> = {}): Assignment {
  const assignment = cloneSnapshot().assignments.find((candidate) => candidate.id === "assign_001");

  if (!assignment) {
    throw new Error("Fixture assignment missing.");
  }

  return {
    ...assignment,
    deliveredAt: now,
    deliveryStatus: "delivered",
    status: "assigned",
    studentVisible: true,
    deliveryReadiness: {
      ...assignment.deliveryReadiness,
      blockers: [],
      recommendedActions: [],
      status: "delivered",
      studentVisible: true,
      warnings: []
    },
    ...overrides
  };
}

describe("hydrate enterprise assignment delivery mutation result", () => {
  it("keeps full mutation snapshots authoritative when the API returns one", () => {
    const previousSnapshot = cloneSnapshot();
    const assignment = deliveredAssignment();
    const snapshot = {
      ...cloneSnapshot(),
      assignments: [assignment]
    };

    expect(
      hydrateEnterpriseAssignmentDeliveryMutationResult(previousSnapshot, {
        assignment,
        blockers: [],
        deliveryStatus: "delivered",
        snapshot,
        studentVisible: true,
        warnings: []
      }).snapshot
    ).toBe(snapshot);
  });

  it("hydrates snapshot-less Worker assignment delivery results onto the existing assignment", () => {
    const previousSnapshot = cloneSnapshot();
    const assignment = deliveredAssignment({
      deliveryNote: "Published after review."
    });
    const hydrated = hydrateEnterpriseAssignmentDeliveryMutationResult(previousSnapshot, {
      assignment,
      blockers: [],
      deliveryStatus: "delivered",
      studentVisible: true,
      warnings: ["lms_sync_pending"]
    });
    const updatedAssignment = hydrated.snapshot.assignments.find(
      (candidate) => candidate.id === "assign_001"
    );

    expect(updatedAssignment).toEqual(assignment);
    expect(hydrated.assignment).toEqual(assignment);
    expect(hydrated.deliveryStatus).toBe("delivered");
    expect(hydrated.studentVisible).toBe(true);
    expect(hydrated.warnings).toEqual(["lms_sync_pending"]);
  });

  it("fails closed when a snapshot-less Worker result targets a missing assignment", () => {
    const assignment = deliveredAssignment({ id: "missing_assignment" });

    expect(() =>
      hydrateEnterpriseAssignmentDeliveryMutationResult(cloneSnapshot(), {
        assignment,
        blockers: [],
        deliveryStatus: "delivered",
        studentVisible: true,
        warnings: []
      })
    ).toThrow("Assignment delivery mutation cannot hydrate a missing assignment.");
  });

  it("rejects malformed or secret-bearing Worker assignment delivery payloads", () => {
    const previousSnapshot = cloneSnapshot();
    const assignment = deliveredAssignment();

    expect(() =>
      hydrateEnterpriseAssignmentDeliveryMutationResult(previousSnapshot, {
        assignment: {
          ...assignment,
          sessionToken: "dst1.secret"
        } as never,
        blockers: [],
        deliveryStatus: "delivered",
        studentVisible: true,
        warnings: []
      })
    ).toThrow("Invalid enterprise assignment delivery mutation result.");

    expect(() =>
      hydrateEnterpriseAssignmentDeliveryMutationResult(previousSnapshot, {
        assignment: {
          ...assignment,
          deliveryReadiness: {
            ...assignment.deliveryReadiness,
            webhookSecret: "secret"
          }
        } as never,
        blockers: [],
        deliveryStatus: "delivered",
        studentVisible: true,
        warnings: []
      })
    ).toThrow("Invalid enterprise assignment delivery mutation result.");

    expect(() =>
      hydrateEnterpriseAssignmentDeliveryMutationResult(previousSnapshot, {
        assignment,
        blockers: [],
        deliveryStatus: "closed",
        studentVisible: true,
        warnings: []
      })
    ).toThrow("Invalid enterprise assignment delivery mutation result.");
  });
});
