import { describe, expect, it } from "vitest";
import type {
  Assignment,
  ClassroomGroup,
  StudentSubmission
} from "../../src/features/enterprise/types";
import { applySubmissionSummaries } from "./enterpriseSubmissionSummaries";

function assignment(overrides: Partial<Assignment> = {}): Assignment {
  return {
    classroomId: "classroom_unit",
    deliveryReadiness: {
      approvalReady: true,
      blockers: [],
      dueDateReady: true,
      lmsReady: true,
      recommendedActions: [],
      resourceReady: true,
      status: "ready",
      studentVisible: true,
      warnings: []
    },
    deliveryStatus: "delivered",
    dueAt: "2026-06-20T00:00:00.000Z",
    id: "assignment_unit",
    resourceType: "worksheet",
    status: "assigned",
    studentCompletionRate: 0.25,
    studentVisible: true,
    tenantId: "tenant_unit",
    title: "Water cycle worksheet",
    ...overrides
  };
}

function classroom(overrides: Partial<ClassroomGroup> = {}): ClassroomGroup {
  return {
    gradeLevel: "Grade 4",
    id: "classroom_unit",
    name: "Grade 4 Science",
    studentCount: 4,
    subjectFocus: ["science"],
    teacherId: "teacher_unit",
    tenantId: "tenant_unit",
    ...overrides
  };
}

function submission(overrides: Partial<StudentSubmission> = {}): StudentSubmission {
  return {
    assignmentId: "assignment_unit",
    classroomId: "classroom_unit",
    id: "submission_unit",
    maxScore: 10,
    responseText: "Student response",
    status: "submitted",
    studentId: "student_unit",
    studentName: "Student Unit",
    submittedAt: "2026-06-15T08:00:00.000Z",
    tenantId: "tenant_unit",
    ...overrides
  };
}

describe("enterprise submission summaries", () => {
  it("counts submissions and reviewed work, then computes average score and completion rate", () => {
    const [summarized] = applySubmissionSummaries(
      [assignment()],
      [
        submission({
          id: "submission_reviewed_1",
          score: 8,
          status: "reviewed"
        }),
        submission({
          id: "submission_reviewed_2",
          score: 6,
          status: "returned"
        }),
        submission({
          id: "submission_submitted"
        })
      ],
      [classroom()]
    );

    expect(summarized.submittedCount).toBe(3);
    expect(summarized.reviewedCount).toBe(2);
    expect(summarized.averageScore).toBe(0.7);
    expect(summarized.studentCompletionRate).toBe(0.75);
  });

  it("uses rubric score rates when reviewed submissions include criterion scores", () => {
    const [summarized] = applySubmissionSummaries(
      [assignment()],
      [
        submission({
          id: "submission_rubric",
          score: 1,
          status: "reviewed",
          rubricScores: [
            {
              criterionId: "criterion_content",
              label: "Content",
              maxScore: 4,
              score: 4,
              standardIds: ["SCI.4.1"]
            },
            {
              criterionId: "criterion_vocab",
              label: "Vocabulary",
              maxScore: 6,
              score: 3,
              standardIds: ["SCI.4.2"]
            }
          ]
        })
      ],
      [classroom({ studentCount: 2 })]
    );

    expect(summarized.averageScore).toBe(0.7);
    expect(summarized.studentCompletionRate).toBe(0.5);
  });

  it("preserves existing score and completion values when no submissions exist", () => {
    const [summarized] = applySubmissionSummaries(
      [
        assignment({
          averageScore: 0.82,
          studentCompletionRate: 0.4
        })
      ],
      [],
      [classroom()]
    );

    expect(summarized.submittedCount).toBe(0);
    expect(summarized.reviewedCount).toBe(0);
    expect(summarized.averageScore).toBe(0.82);
    expect(summarized.studentCompletionRate).toBe(0.4);
  });
});
