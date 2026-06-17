import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { buildLocalDistrictLaunchConsole } from "./enterpriseLocalDistrictLaunchConsole";
import { enterpriseSnapshot } from "./mockEnterpriseData";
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
} from "./types";

const now = new Date("2026-06-16T12:00:00.000Z");

function cloneEnterpriseSnapshot(): EnterpriseSnapshot {
  return JSON.parse(JSON.stringify(enterpriseSnapshot)) as EnterpriseSnapshot;
}

function organizationUnit(overrides: Partial<OrganizationUnit>): OrganizationUnit {
  return {
    adminUserIds: [],
    createdAt: "2026-06-01T00:00:00.000Z",
    gradeBands: [],
    id: "unit",
    name: "Unit",
    status: "active",
    studentLimit: 100,
    teacherSeatLimit: 10,
    tenantId: "tenant_northview",
    type: "school",
    updatedAt: "2026-06-14T00:00:00.000Z",
    ...overrides
  };
}

function districtConsoleSnapshot(): EnterpriseSnapshot {
  const snapshot = cloneEnterpriseSnapshot();
  const district = organizationUnit({
    id: "district",
    name: "Northview District",
    studentLimit: 500,
    teacherSeatLimit: 50,
    type: "district"
  });
  const launchedSchool = organizationUnit({
    id: "school_launched",
    name: "Launched School",
    parentId: district.id
  });
  const blockedSchool = organizationUnit({
    id: "school_blocked",
    name: "Blocked School",
    parentId: district.id
  });
  const archivedSchool = organizationUnit({
    id: "school_archived",
    name: "Archived School",
    parentId: district.id,
    status: "archived"
  });

  snapshot.tenant = {
    ...snapshot.tenant,
    billingStatus: "active",
    status: "active",
    studentLimit: 500,
    seatLimit: 50
  };
  snapshot.organizationUnits = [district, launchedSchool, blockedSchool, archivedSchool];
  snapshot.implementationChecklist = snapshot.implementationChecklist.map((step) => ({
    ...step,
    status: "completed"
  }));
  snapshot.policyViolations = [];
  snapshot.planLimitEvents = [];
  snapshot.dataSubjectRequests = [];
  snapshot.sso = {
    ...snapshot.sso,
    enforcedForStaff: true,
    status: "connected"
  };
  snapshot.ssoClaimMappings = [
    {
      id: "mapping_staff",
      tenantId: snapshot.tenant.id,
      matchType: "group",
      claimKey: "groups",
      matchValue: "teachers",
      assignedRoles: ["teacher"],
      status: "enabled",
      createdAt: "2026-06-01T00:00:00.000Z",
      updatedAt: "2026-06-01T00:00:00.000Z",
      updatedByName: "Owner"
    }
  ];
  snapshot.securityPolicy = {
    ...snapshot.securityPolicy,
    allowedEmailDomains: ["northview.edu"],
    dataRetentionDays: 365
  };
  snapshot.compliancePolicies = snapshot.compliancePolicies.map((policy, index) => ({
    ...policy,
    status: index === 0 ? "enabled" : policy.status
  }));
  snapshot.aiSafetyEvaluations = [
    {
      id: "ai_needs_review",
      tenantId: snapshot.tenant.id,
      resourceId: "resource_ai_review",
      resourceTitle: "Photosynthesis worksheet",
      resourceType: "worksheet",
      subject: "science",
      gradeLevel: "Grade 4",
      status: "needs_review",
      riskLevel: "medium",
      flags: [],
      checkedAt: "2026-06-15T12:00:00.000Z",
      teacherReviewRequired: true,
      modelProvider: "demo",
      promptPolicyVersion: "digentra-resource-policy-2026-06",
      inputFingerprint: "fingerprint_ai_review",
      sourceTopic: "Photosynthesis"
    },
    {
      id: "ai_blocked",
      tenantId: snapshot.tenant.id,
      resourceId: "resource_ai_blocked",
      resourceTitle: "Sensitive topic quiz",
      resourceType: "quiz",
      subject: "science",
      gradeLevel: "Grade 4",
      status: "blocked",
      riskLevel: "high",
      flags: [],
      checkedAt: "2026-06-15T11:00:00.000Z",
      teacherReviewRequired: true,
      modelProvider: "demo",
      promptPolicyVersion: "digentra-resource-policy-2026-06",
      inputFingerprint: "fingerprint_ai_blocked",
      sourceTopic: "Sensitive topic"
    }
  ] as AiSafetyEvaluation[];
  snapshot.approvals = [
    {
      id: "approval_backfill",
      tenantId: snapshot.tenant.id,
      requesterId: "teacher_blocked",
      requesterName: "Teacher Blocked",
      requesterRole: "teacher",
      organizationUnitId: blockedSchool.id,
      organizationUnitName: blockedSchool.name,
      requestType: "resource",
      resourceId: "resource_backfill",
      resourceTitle: "Backfilled approval",
      resourceType: "worksheet",
      title: "Backfilled approval",
      subject: "science",
      gradeLevel: "Grade 4",
      status: "pending",
      riskFlags: [],
      submittedAt: "2026-06-10T00:00:00.000Z"
    } as ApprovalRequest
  ];
  snapshot.reviewTasks = [
    {
      id: "review_overdue",
      tenantId: snapshot.tenant.id,
      approvalId: "approval_existing",
      approvalRequestType: "resource",
      title: "Review launched school packet",
      taskType: "resource_approval",
      status: "open",
      priority: "normal",
      assignedRole: "curriculum_lead",
      organizationUnitId: launchedSchool.id,
      organizationUnitName: launchedSchool.name,
      dueAt: "2026-06-16T08:00:00.000Z",
      createdAt: "2026-06-15T08:00:00.000Z",
      slaHours: 48
    } as ReviewTask
  ];
  snapshot.teachers = [
    {
      id: "teacher_launched",
      tenantId: snapshot.tenant.id,
      name: "Teacher Launched",
      email: "teacher.launched@northview.edu",
      roles: ["teacher"],
      status: "active",
      organizationUnitId: launchedSchool.id,
      resourcesCreated: 4,
      lastActiveAt: "2026-06-15T10:00:00.000Z"
    } as TeacherSeat
  ];
  snapshot.students = [
    {
      id: "student_launched",
      tenantId: snapshot.tenant.id,
      name: "Student Launched",
      status: "active",
      organizationUnitId: launchedSchool.id,
      gradeLevel: "Grade 4",
      classroomId: "classroom_launched",
      activeAssignments: 1
    } as StudentAccount
  ];
  snapshot.classrooms = [
    {
      id: "classroom_launched",
      tenantId: snapshot.tenant.id,
      name: "Grade 4 Science",
      gradeLevel: "Grade 4",
      organizationUnitId: launchedSchool.id,
      teacherId: "teacher_launched",
      studentCount: 1,
      subjectFocus: ["science"]
    } as ClassroomGroup
  ];
  snapshot.assignments = [
    {
      id: "assignment_launched",
      tenantId: snapshot.tenant.id,
      classroomId: "classroom_launched",
      organizationUnitId: launchedSchool.id,
      title: "Water cycle worksheet",
      resourceType: "worksheet",
      status: "assigned",
      deliveryStatus: "delivered",
      studentVisible: true,
      deliveryReadiness: {
        status: "delivered",
        studentVisible: true,
        resourceReady: true,
        approvalReady: true,
        lmsReady: true,
        dueDateReady: true,
        blockers: [],
        warnings: [],
        recommendedActions: []
      },
      studentCompletionRate: 0.8,
      dueAt: "2026-06-20T00:00:00.000Z"
    } as Assignment
  ];
  snapshot.tenantHealth = {
    ...snapshot.tenantHealth,
    recommendedActions: ["Review district rollout risks."]
  };

  return snapshot;
}

describe("enterprise local district launch console", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(now);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("summarizes district rollout status from an explicit snapshot without API state access", () => {
    const console = buildLocalDistrictLaunchConsole(districtConsoleSnapshot());
    const district = console.unitSummaries.find((unit) => unit.organizationUnitId === "district");
    const launchedSchool = console.unitSummaries.find(
      (unit) => unit.organizationUnitId === "school_launched"
    );
    const blockedSchool = console.unitSummaries.find(
      (unit) => unit.organizationUnitId === "school_blocked"
    );

    expect(console.generatedAt).toBe("2026-06-16T12:00:00.000Z");
    expect(console.totalUnits).toBe(3);
    expect(console.schoolUnits).toBe(2);
    expect(console.activeSchools).toBe(2);
    expect(console.unitSummaries.some((unit) => unit.organizationUnitId === "school_archived")).toBe(false);
    expect(console.aiSafetyNeedsReview).toBe(1);
    expect(console.aiSafetyBlocked).toBe(2);
    expect(console.openReviewTasks).toBe(2);
    expect(console.overdueReviewTasks).toBe(1);
    expect(console.overallStatus).toBe("blocked");
    expect(console.recommendedActions).toContain("Review district rollout risks.");

    expect(district).toMatchObject({
      activeAssignments: 1,
      aiSafetyNeedsReview: 3,
      deliveredAssignments: 1,
      teacherSeatsUsed: 1,
      studentsUsed: 1
    });
    expect(launchedSchool).toMatchObject({
      averageCompletionRate: 0.8,
      deliveredAssignments: 1,
      openReviewTasks: 1,
      overdueReviewTasks: 1,
      teacherSeatsUsed: 1
    });
    expect(blockedSchool).toMatchObject({
      launchStatus: "blocked",
      openReviewTasks: 1,
      overdueReviewTasks: 0
    });
    expect(blockedSchool?.blockers).toEqual(
      expect.arrayContaining([
        "No active teacher seats are assigned.",
        "No student accounts are assigned.",
        "No classrooms are configured."
      ])
    );
    expect(blockedSchool?.warnings).toContain("1 review task(s) are still open.");
  });
});
