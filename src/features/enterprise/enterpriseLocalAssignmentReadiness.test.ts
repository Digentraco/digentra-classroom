import { describe, expect, it } from "vitest";
import { enterpriseSnapshot } from "./mockEnterpriseData";
import {
  buildLocalAdoptionAssignmentResource,
  buildLocalAssignmentReadiness,
  localResourceTypeLabel
} from "./enterpriseLocalAssignmentReadiness";
import { Assignment } from "./types";

const now = "2026-06-16T12:00:00.000Z";
const nowMs = new Date(now).getTime();

function assignment(overrides: Partial<Assignment> = {}): Assignment {
  const base = enterpriseSnapshot.assignments[0];
  const resource = buildLocalAdoptionAssignmentResource(enterpriseSnapshot, base, now);

  return {
    ...base,
    status: "draft",
    deliveryStatus: "ready",
    studentVisible: false,
    approvalStatus: "approved",
    dueAt: "2026-06-20T15:00:00.000Z",
    resource,
    lmsSyncStatus: "not_synced",
    ...overrides
  };
}

describe("enterprise local assignment readiness", () => {
  it("marks a complete assignment ready before it is made visible", () => {
    const readiness = buildLocalAssignmentReadiness(
      enterpriseSnapshot,
      assignment(),
      nowMs
    );

    expect(readiness).toMatchObject({
      status: "ready",
      studentVisible: false,
      resourceReady: true,
      approvalReady: true,
      lmsReady: true,
      dueDateReady: true,
      blockers: [],
      warnings: []
    });
  });

  it("keeps delivery not ready when resource, approval, and future due date are missing", () => {
    const readiness = buildLocalAssignmentReadiness(
      enterpriseSnapshot,
      assignment({
        resource: undefined,
        approvalStatus: "pending",
        dueAt: "2026-06-15T15:00:00.000Z"
      }),
      nowMs
    );

    expect(readiness.status).toBe("not_ready");
    expect(readiness.studentVisible).toBe(false);
    expect(readiness.blockers).toEqual(
      expect.arrayContaining([
        "Attach a generated resource before delivery.",
        "Approved curriculum review is required before students can see this assignment.",
        "Due date must be in the future before publishing."
      ])
    );
    expect(readiness.recommendedActions).toEqual(
      expect.arrayContaining([
        "Open the assignment draft and attach a classroom-ready resource.",
        "Submit or approve the resource before publishing.",
        "Set a future due date."
      ])
    );
  });

  it("keeps delivered assignments visible after the due date has passed", () => {
    const readiness = buildLocalAssignmentReadiness(
      enterpriseSnapshot,
      assignment({
        deliveryStatus: "delivered",
        dueAt: "2026-06-15T15:00:00.000Z",
        studentVisible: true
      }),
      nowMs
    );

    expect(readiness).toMatchObject({
      blockers: [],
      dueDateReady: false,
      status: "delivered",
      studentVisible: true
    });
  });

  it("builds adoption handoff resources from classroom metadata", () => {
    const resource = buildLocalAdoptionAssignmentResource(
      enterpriseSnapshot,
      assignment({ title: "Launch Water Cycle Practice" }),
      now
    );

    expect(localResourceTypeLabel("exit_ticket")).toBe("Exit Ticket");
    expect(resource).toMatchObject({
      id: "assign_001_adoption_resource",
      title: "Launch Water Cycle Practice",
      subtitle: "Grade 4 Worksheet",
      gradeLevel: "Grade 4",
      subject: "science",
      resourceType: "Worksheet",
      createdAt: now,
      teacherNote: "Teacher note: Review this launch handoff resource before classroom use."
    });
    expect(resource.governance).toMatchObject({
      status: "cleared",
      riskLevel: "low",
      checkedAt: now,
      teacherReviewRequired: false
    });
    expect(resource.input).toMatchObject({
      resourceType: "worksheet",
      subject: "science",
      gradeLevel: "Grade 4",
      colorMode: "black_white"
    });
  });
});
