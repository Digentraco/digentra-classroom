import { describe, expect, it } from "vitest";
import { enterpriseSnapshot } from "../../src/features/enterprise/mockEnterpriseData";
import type { Assignment } from "../../src/features/enterprise/types";
import {
  adoptionAssignmentPreparationAuditPayloads,
  adoptionAssignmentsToPrepare,
  adoptionAssignmentsToPublish,
  adoptionLmsIntegration,
  adoptionReadinessMilestoneIds,
  adoptionReadinessNote,
  applyAdoptionAssignmentPreparation,
  prepareAdoptionAssignment,
  shouldHardenAdoptionLms
} from "./enterpriseAdoptionReadinessHardening";

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function assignment(overrides: Partial<Assignment> = {}): Assignment {
  return {
    ...clone(enterpriseSnapshot.assignments[0]),
    id: "assignment_adoption_unit",
    approvalStatus: "pending",
    deliveryStatus: "not_ready",
    resource: undefined,
    studentVisible: false,
    ...overrides
  };
}

describe("enterprise adoption readiness hardening", () => {
  it("normalizes notes and milestone selections", () => {
    expect(adoptionReadinessNote({ actorName: "Admin", note: "  Done  " })).toBe("Done");
    expect(adoptionReadinessNote({ actorName: "Admin" })).toBe(
      "Adoption readiness hardened by Admin."
    );
    expect(Array.from(adoptionReadinessMilestoneIds({}))).toEqual([
      "success_launch_gate",
      "success_teacher_enablement"
    ]);
    expect(Array.from(adoptionReadinessMilestoneIds({ completeTeacherEnablement: false }))).toEqual([
      "success_launch_gate"
    ]);
  });

  it("selects assignments that need publishing and preparation", () => {
    const publishable = assignment();
    const delivered = assignment({
      id: "assignment_delivered",
      deliveryStatus: "delivered",
      studentVisible: true
    });
    const approvedWithResource = assignment({
      id: "assignment_ready",
      approvalStatus: "approved",
      resource: prepareAdoptionAssignment({
        assignment: assignment({ id: "assignment_ready_source" }),
        now: "2026-06-14T00:00:00.000Z",
        snapshot: clone(enterpriseSnapshot)
      }).resource,
      studentVisible: false
    });

    expect(adoptionAssignmentsToPublish([publishable, delivered, approvedWithResource]).map((item) => item.id)).toEqual([
      "assignment_adoption_unit",
      "assignment_ready"
    ]);
    expect(adoptionAssignmentsToPrepare([publishable, approvedWithResource]).map((item) => item.id)).toEqual([
      "assignment_adoption_unit"
    ]);
  });

  it("prepares an adoption assignment with a safe resource and readiness state", () => {
    const prepared = prepareAdoptionAssignment({
      assignment: assignment(),
      now: "2026-06-14T00:00:00.000Z",
      snapshot: clone(enterpriseSnapshot)
    });

    expect(prepared.approvalStatus).toBe("approved");
    expect(prepared.resource).toMatchObject({
      id: "assignment_adoption_unit_adoption_resource",
      governance: {
        status: "cleared"
      }
    });
    expect(prepared.deliveryStatus).not.toBe("not_ready");
    expect(prepared.deliveryReadiness.resourceReady).toBe(true);
  });

  it("applies adoption assignment preparation and exposes audit payloads", () => {
    const needsPreparation = assignment();
    const alreadyReady = assignment({
      approvalStatus: "approved",
      id: "assignment_ready",
      resource: prepareAdoptionAssignment({
        assignment: assignment({ id: "assignment_ready_source" }),
        now: "2026-06-14T00:00:00.000Z",
        snapshot: clone(enterpriseSnapshot)
      }).resource
    });
    const snapshot = {
      ...clone(enterpriseSnapshot),
      assignments: [needsPreparation, alreadyReady]
    };
    const application = applyAdoptionAssignmentPreparation({
      assignmentIds: [needsPreparation.id],
      now: "2026-06-14T00:00:00.000Z",
      snapshot
    });

    expect(application.preparedAssignmentIds).toEqual([needsPreparation.id]);
    expect(application.snapshot.assignments[0]).toMatchObject({
      approvalStatus: "approved",
      resource: {
        id: "assignment_adoption_unit_adoption_resource"
      }
    });
    expect(application.snapshot.assignments[1]).toEqual(alreadyReady);
    expect(
      adoptionAssignmentPreparationAuditPayloads({
        assignments: [needsPreparation],
        note: "Ready"
      })
    ).toEqual([
      {
        assignmentId: "assignment_adoption_unit",
        metadata: {
          approvalStatus: "approved",
          note: "Ready",
          resourceId: "assignment_adoption_unit_adoption_resource"
        }
      }
    ]);
  });

  it("selects LMS integration and hardening intent", () => {
    const connectedIntegration = enterpriseSnapshot.integrations.find(
      (integration) => integration.status === "connected"
    );

    expect(
      adoptionLmsIntegration({
        integrations: enterpriseSnapshot.integrations
      })
    ).toEqual(connectedIntegration);
    expect(
      adoptionLmsIntegration({
        integrations: enterpriseSnapshot.integrations,
        lmsIntegrationId: connectedIntegration?.id
      })
    ).toEqual(connectedIntegration);
    expect(
      shouldHardenAdoptionLms({
        connectedLmsIntegration: connectedIntegration,
        syncAssignmentsToLms: true
      })
    ).toBe(true);
    expect(
      shouldHardenAdoptionLms({
        connectedLmsIntegration: connectedIntegration,
        syncAssignmentsToLms: false
      })
    ).toBe(false);
  });
});
