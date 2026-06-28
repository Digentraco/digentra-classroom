import { describe, expect, it } from "vitest";
import {
  hydrateEnterpriseAssignmentLmsSyncMutationResult
} from "./enterpriseAssignmentLmsSyncMutationResult";
import { enterpriseSnapshot } from "./mockEnterpriseData";
import type { Assignment, EnterpriseSnapshot, LmsSyncRun } from "./types";

const now = "2026-06-26T11:15:00.000Z";

function cloneSnapshot(): EnterpriseSnapshot {
  return structuredClone(enterpriseSnapshot);
}

function syncedAssignment(overrides: Partial<Assignment> = {}): Assignment {
  const assignment = cloneSnapshot().assignments.find((candidate) => candidate.id === "assign_001");

  if (!assignment) {
    throw new Error("Fixture assignment missing.");
  }

  return {
    ...assignment,
    deliveryReadiness: {
      ...assignment.deliveryReadiness,
      lmsReady: true,
      status: assignment.studentVisible ? "delivered" : "ready"
    },
    deliveryStatus: assignment.studentVisible ? "delivered" : "ready",
    lmsExternalUrl: "https://classroom.example.digentra.local/assignments/assign_001",
    lmsIntegrationId: "lms_google_classroom",
    lmsName: "Google Classroom",
    lmsSyncStatus: "synced",
    lmsSyncedAt: now,
    ...overrides
  };
}

function lmsSyncRun(overrides: Partial<LmsSyncRun> = {}): LmsSyncRun {
  return {
    assignmentId: "assign_001",
    assignmentTitle: "Rhetorical Analysis Draft",
    attempt: 1,
    classroomId: "classroom_001",
    classroomName: "English 10",
    completedAt: now,
    externalUrl: "https://classroom.example.digentra.local/assignments/assign_001",
    id: "lms_run_assign_001_1782472500000_ab12cd34",
    integrationId: "lms_google_classroom",
    integrationName: "Google Classroom",
    maxAttempts: 3,
    queuedAt: now,
    startedAt: now,
    status: "synced",
    tenantId: enterpriseSnapshot.tenant.id,
    triggeredById: enterpriseSnapshot.user.id,
    triggeredByName: enterpriseSnapshot.user.name,
    ...overrides
  };
}

describe("hydrate enterprise assignment LMS sync mutation result", () => {
  it("keeps full mutation snapshots authoritative when the API returns one", () => {
    const previousSnapshot = cloneSnapshot();
    const assignment = syncedAssignment();
    const run = lmsSyncRun();
    const snapshot = {
      ...cloneSnapshot(),
      assignments: [assignment],
      lmsSyncRuns: [run]
    };

    expect(
      hydrateEnterpriseAssignmentLmsSyncMutationResult(previousSnapshot, {
        assignment,
        lmsSyncRun: run,
        snapshot
      }).snapshot
    ).toBe(snapshot);
  });

  it("hydrates snapshot-less Worker LMS sync results onto assignment and queue state", () => {
    const previousSnapshot = cloneSnapshot();
    const assignment = syncedAssignment();
    const run = lmsSyncRun();
    const hydrated = hydrateEnterpriseAssignmentLmsSyncMutationResult(previousSnapshot, {
      assignment,
      lmsSyncRun: run
    });

    expect(hydrated.snapshot.assignments.find((candidate) => candidate.id === "assign_001")).toEqual(
      assignment
    );
    expect(hydrated.snapshot.lmsSyncRuns[0]).toEqual(run);
    expect(hydrated.assignment).toEqual(assignment);
    expect(hydrated.lmsSyncRun).toEqual(run);
  });

  it("fails closed when a snapshot-less Worker result targets a missing assignment", () => {
    const assignment = syncedAssignment({ id: "missing_assignment" });

    expect(() =>
      hydrateEnterpriseAssignmentLmsSyncMutationResult(cloneSnapshot(), {
        assignment,
        lmsSyncRun: lmsSyncRun({ assignmentId: "missing_assignment" })
      })
    ).toThrow("Assignment delivery mutation cannot hydrate a missing assignment.");
  });

  it("rejects malformed, secret-bearing, or cross-tenant LMS sync payloads", () => {
    const previousSnapshot = cloneSnapshot();
    const assignment = syncedAssignment();
    const run = lmsSyncRun();

    expect(() =>
      hydrateEnterpriseAssignmentLmsSyncMutationResult(previousSnapshot, {
        assignment,
        lmsSyncRun: {
          ...run,
          webhookSecret: "secret"
        } as never
      })
    ).toThrow("Invalid enterprise assignment LMS sync mutation result.");

    expect(() =>
      hydrateEnterpriseAssignmentLmsSyncMutationResult(previousSnapshot, {
        assignment,
        lmsSyncRun: {
          ...run,
          assignmentId: "assign_002"
        }
      })
    ).toThrow("Invalid enterprise assignment LMS sync mutation result.");

    expect(() =>
      hydrateEnterpriseAssignmentLmsSyncMutationResult(previousSnapshot, {
        assignment,
        lmsSyncRun: {
          ...run,
          tenantId: "tenant_other"
        }
      })
    ).toThrow("Assignment LMS sync mutation cannot hydrate a cross-tenant run.");
  });
});
