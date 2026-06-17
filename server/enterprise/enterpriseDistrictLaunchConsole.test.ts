import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type {
  AiSafetyEvaluation,
  ApprovalRequest,
  Assignment,
  ClassroomGroup,
  EnterpriseSnapshot,
  OrganizationUnit,
  ReviewTask,
  StudentAccount,
  TeacherSeat
} from "../../src/features/enterprise/types";
import { buildDistrictLaunchConsole } from "./enterpriseDistrictLaunchConsole";

const now = new Date("2026-06-14T12:00:00.000Z");

function unit(overrides: Partial<OrganizationUnit>): OrganizationUnit {
  return {
    adminUserIds: [],
    createdAt: "2026-06-14T00:00:00.000Z",
    gradeBands: [],
    id: "unit",
    name: "Unit",
    status: "active",
    studentLimit: 100,
    teacherSeatLimit: 10,
    tenantId: "tenant_unit",
    type: "school",
    ...overrides
  };
}

function snapshotFixture(): EnterpriseSnapshot {
  const district = unit({
    id: "district",
    name: "District",
    type: "district",
    studentLimit: 500,
    teacherSeatLimit: 50
  });
  const schoolA = unit({ id: "school_a", name: "School A", parentId: district.id });
  const schoolB = unit({ id: "school_b", name: "School B", parentId: district.id });
  const archivedSchool = unit({
    id: "school_archived",
    name: "Archived School",
    parentId: district.id,
    status: "archived"
  });

  return {
    aiSafetyEvaluations: [
      {
        id: "ai_needs_review",
        riskLevel: "medium",
        status: "needs_review"
      } as AiSafetyEvaluation,
      {
        id: "ai_blocked",
        riskLevel: "high",
        status: "blocked"
      } as AiSafetyEvaluation
    ],
    approvals: [
      {
        id: "approval_backfill",
        organizationUnitId: schoolB.id,
        organizationUnitName: schoolB.name,
        requestType: "resource",
        riskFlags: [],
        requesterName: "Teacher One",
        resourceType: "worksheet",
        status: "pending",
        submittedAt: "2026-06-10T00:00:00.000Z",
        subject: "science",
        tenantId: "tenant_unit",
        title: "Backfilled approval"
      } as ApprovalRequest
    ],
    assignments: [
      {
        classroomId: "classroom_a",
        deliveryStatus: "delivered",
        id: "assignment_a",
        status: "assigned",
        studentCompletionRate: 0.75,
        studentVisible: true
      } as Assignment
    ],
    classrooms: [
      {
        id: "classroom_a",
        organizationUnitId: schoolA.id
      } as ClassroomGroup
    ],
    launchReadiness: {
      blockers: 1,
      warnings: 2
    },
    organizationUnits: [district, schoolA, schoolB, archivedSchool],
    reviewTasks: [
      {
        approvalId: "approval_existing",
        createdAt: "2026-06-13T00:00:00.000Z",
        dueAt: "2026-06-14T08:00:00.000Z",
        id: "review_overdue",
        organizationUnitId: schoolA.id,
        status: "open",
        tenantId: "tenant_unit"
      } as ReviewTask
    ],
    students: [
      {
        id: "student_a",
        organizationUnitId: schoolA.id,
        status: "active"
      } as StudentAccount
    ],
    teachers: [
      {
        id: "teacher_a",
        organizationUnitId: schoolA.id,
        status: "active"
      } as TeacherSeat
    ],
    tenant: {
      id: "tenant_unit",
      name: "Unit Tenant",
      status: "active"
    },
    tenantHealth: {
      recommendedActions: ["Review district rollout risks."]
    }
  } as EnterpriseSnapshot;
}

describe("enterprise district launch console", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(now);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("summarizes district launch status across active units, review tasks, and AI safety", () => {
    const console = buildDistrictLaunchConsole(snapshotFixture());
    const district = console.unitSummaries.find((unit) => unit.organizationUnitId === "district");
    const schoolA = console.unitSummaries.find((unit) => unit.organizationUnitId === "school_a");
    const schoolB = console.unitSummaries.find((unit) => unit.organizationUnitId === "school_b");

    expect(console).toMatchObject({
      activeSchools: 2,
      aiSafetyBlocked: 1,
      aiSafetyNeedsReview: 1,
      blockedUnits: 3,
      launchBlockers: 1,
      openReviewTasks: 2,
      overdueReviewTasks: 2,
      overallStatus: "blocked",
      schoolUnits: 2,
      totalUnits: 3
    });
    expect(console.unitSummaries.some((unit) => unit.organizationUnitId === "school_archived")).toBe(false);
    expect(district).toMatchObject({
      aiSafetyNeedsReview: 2,
      deliveredAssignments: 1,
      launchStatus: "blocked",
      openReviewTasks: 2,
      overdueReviewTasks: 2
    });
    expect(district?.blockers).toContain("1 tenant launch blocker(s) remain.");
    expect(schoolA).toMatchObject({
      averageCompletionRate: 0.75,
      deliveredAssignments: 1,
      launchStatus: "blocked",
      openReviewTasks: 1,
      overdueReviewTasks: 1,
      teacherSeatsUsed: 1
    });
    expect(schoolB).toMatchObject({
      launchStatus: "blocked",
      openReviewTasks: 1,
      overdueReviewTasks: 1
    });
    expect(schoolB?.blockers).toEqual(
      expect.arrayContaining([
        "No active teacher seats are assigned.",
        "No student accounts are assigned.",
        "No classrooms are configured.",
        "1 review task(s) are overdue."
      ])
    );
    expect(console.recommendedActions).toContain("Review district rollout risks.");
  });
});
