import { describe, expect, it } from "vitest";
import { enterpriseSnapshot } from "./mockEnterpriseData";
import { hydrateEnterpriseStudentSubmissionMutationResult } from "./enterpriseStudentSubmissionMutationResult";
import type { EnterpriseSnapshot, StudentSubmission } from "./types";

const submittedAt = "2026-06-25T23:00:00.000Z";

function cloneSnapshot(): EnterpriseSnapshot {
  return structuredClone(enterpriseSnapshot);
}

function submission(overrides: Partial<StudentSubmission> = {}): StudentSubmission {
  return {
    assignmentId: "assign_001",
    classroomId: "class_004",
    id: "submission_worker_student_001",
    maxScore: 10,
    responseText: "I observed evaporation and condensation in the class model.",
    status: "submitted",
    studentId: "student_001",
    studentName: "Jordan Lee",
    submittedAt,
    tenantId: "tenant_northview",
    ...overrides
  };
}

describe("hydrate enterprise student submission mutation result", () => {
  it("keeps full mutation snapshots authoritative when the API returns one", () => {
    const previousSnapshot = cloneSnapshot();
    const createdSubmission = submission();
    const snapshot = {
      ...cloneSnapshot(),
      studentSubmissions: [createdSubmission]
    };

    expect(
      hydrateEnterpriseStudentSubmissionMutationResult(previousSnapshot, {
        assignmentSummary: {
          assignmentId: "assign_001",
          reviewedCount: 0,
          studentCompletionRate: 0.25,
          submittedCount: 1
        },
        snapshot,
        submission: createdSubmission
      }).snapshot
    ).toBe(snapshot);
  });

  it("hydrates snapshot-less Worker submission results onto submissions and assignment summary", () => {
    const previousSnapshot = cloneSnapshot();
    const createdSubmission = submission();
    const hydrated = hydrateEnterpriseStudentSubmissionMutationResult(previousSnapshot, {
      assignmentSummary: {
        assignmentId: "assign_001",
        reviewedCount: 0,
        studentCompletionRate: 0.5,
        submittedCount: 2
      },
      submission: createdSubmission
    });

    expect(hydrated.submission).toEqual(createdSubmission);
    expect(hydrated.snapshot.studentSubmissions[0]).toEqual(createdSubmission);
    expect(
      hydrated.snapshot.assignments.find((candidate) => candidate.id === "assign_001")
    ).toMatchObject({
      reviewedCount: 0,
      studentCompletionRate: 0.5,
      submittedCount: 2
    });
  });

  it("replaces existing snapshot-less Worker submissions by assignment and student", () => {
    const previousSnapshot = {
      ...cloneSnapshot(),
      studentSubmissions: [
        submission({
          id: "submission_existing",
          responseText: "Old answer"
        })
      ]
    };
    const updatedSubmission = submission({
      id: "submission_existing",
      responseText: "Updated answer"
    });
    const hydrated = hydrateEnterpriseStudentSubmissionMutationResult(previousSnapshot, {
      assignmentSummary: {
        assignmentId: "assign_001",
        reviewedCount: 0,
        studentCompletionRate: 0.25,
        submittedCount: 1
      },
      submission: updatedSubmission
    });

    expect(hydrated.snapshot.studentSubmissions).toEqual([updatedSubmission]);
  });

  it("hydrates snapshot-less Worker review results onto existing submissions", () => {
    const previousSubmission = submission({
      id: "submission_existing",
      responseText: "Needs review"
    });
    const previousSnapshot = {
      ...cloneSnapshot(),
      studentSubmissions: [previousSubmission]
    };
    const reviewedSubmission = submission({
      feedback: "Strong evidence with accurate vocabulary.",
      id: "submission_existing",
      masteryBand: "secure",
      reviewedAt: "2026-06-26T10:00:00.000Z",
      reviewedById: "teacher_001",
      reviewedByName: "Aylin Demir",
      rubricScores: [
        {
          criterionId: "crit_water_stages",
          label: "Cycle stages",
          maxScore: 4,
          score: 3,
          standardIds: ["std_sci_4_earth_01"]
        }
      ],
      score: 8,
      status: "reviewed"
    });
    const hydrated = hydrateEnterpriseStudentSubmissionMutationResult(previousSnapshot, {
      assignmentSummary: {
        assignmentId: "assign_001",
        averageScore: 0.8,
        reviewedCount: 1,
        studentCompletionRate: 0.25,
        submittedCount: 1
      },
      submission: reviewedSubmission
    });

    expect(hydrated.snapshot.studentSubmissions).toEqual([reviewedSubmission]);
    expect(
      hydrated.snapshot.assignments.find((candidate) => candidate.id === "assign_001")
    ).toMatchObject({
      averageScore: 0.8,
      reviewedCount: 1,
      studentCompletionRate: 0.25,
      submittedCount: 1
    });
  });

  it("rejects malformed, secret-bearing, or cross-boundary Worker submission payloads", () => {
    const previousSnapshot = cloneSnapshot();

    expect(() =>
      hydrateEnterpriseStudentSubmissionMutationResult(previousSnapshot, {
        assignmentSummary: {
          assignmentId: "assign_001",
          reviewedCount: 0,
          studentCompletionRate: 0.25,
          submittedCount: 1
        },
        submission: {
          ...submission(),
          sessionToken: "dst1.secret"
        } as never
      })
    ).toThrow("Invalid enterprise student submission mutation result.");

    expect(() =>
      hydrateEnterpriseStudentSubmissionMutationResult(previousSnapshot, {
        assignmentSummary: {
          assignmentId: "assign_001",
          reviewedCount: 0,
          studentCompletionRate: 0.25,
          submittedCount: 1
        },
        submission: submission({
          tenantId: "tenant_other"
        })
      })
    ).toThrow("Student submission mutation cannot hydrate a cross-tenant submission.");

    expect(() =>
      hydrateEnterpriseStudentSubmissionMutationResult(previousSnapshot, {
        assignmentSummary: {
          assignmentId: "assign_001",
          reviewedCount: 0,
          studentCompletionRate: 0.25,
          submittedCount: 1
        },
        submission: submission({
          classroomId: "class_005"
        })
      })
    ).toThrow("Student submission mutation cannot hydrate a missing student.");
  });
});
