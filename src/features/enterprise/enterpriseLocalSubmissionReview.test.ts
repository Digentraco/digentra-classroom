import { describe, expect, it } from "vitest";
import { EnterpriseApiError } from "./enterpriseApiErrors";
import { runLocalStudentSubmissionReview } from "./enterpriseLocalSubmissionReview";
import { enterpriseSnapshot } from "./mockEnterpriseData";
import {
  AuditLogEntry,
  EnterpriseSnapshot
} from "./types";

const now = "2026-06-16T21:00:00.000Z";

function snapshot(): EnterpriseSnapshot {
  return structuredClone(enterpriseSnapshot);
}

function auditEntry(
  action: AuditLogEntry["action"],
  entityType: AuditLogEntry["entityType"],
  entityId?: string,
  metadata?: AuditLogEntry["metadata"]
): AuditLogEntry {
  return {
    id: `audit_${action}_${entityId ?? "none"}`,
    tenantId: enterpriseSnapshot.tenant.id,
    actorId: enterpriseSnapshot.user.id,
    actorName: enterpriseSnapshot.user.name,
    actorRoles: enterpriseSnapshot.user.roles,
    action,
    entityType,
    entityId,
    createdAt: now,
    metadata
  };
}

describe("enterprise local submission review", () => {
  it("reviews submissions with rubric scores, clamps criterion scores, and updates assignment summaries", () => {
    const result = runLocalStudentSubmissionReview({
      input: {
        submissionId: "sub_002",
        score: 6,
        maxScore: 10,
        feedback: "Strong revision with all stages included.",
        rubricScores: [
          {
            criterionId: "crit_water_stages",
            score: 5,
            feedback: "All stages are present."
          },
          {
            criterionId: "crit_science_vocab",
            score: 3
          },
          {
            criterionId: "crit_clear_response",
            score: 2,
            feedback: "Clear and concise."
          }
        ]
      },
      snapshot: snapshot(),
      auditLog: [],
      now,
      createAuditLogEntry: auditEntry
    });
    const submission = result.snapshot.studentSubmissions.find((item) => item.id === "sub_002");
    const assignment = result.snapshot.assignments.find((item) => item.id === "assign_001");

    expect(submission).toMatchObject({
      status: "reviewed",
      score: 9,
      maxScore: 10,
      masteryBand: "advanced",
      feedback: "Strong revision with all stages included.",
      reviewedAt: now,
      reviewedById: enterpriseSnapshot.user.id,
      reviewedByName: enterpriseSnapshot.user.name
    });
    expect(submission?.rubricScores?.map((score) => score.score)).toEqual([4, 3, 2]);
    expect(submission?.rubricScores?.[0]).toMatchObject({
      label: "Cycle stages",
      maxScore: 4,
      feedback: "All stages are present.",
      standardIds: ["std_sci_4_earth_01"]
    });
    expect(assignment).toMatchObject({
      submittedCount: 2,
      reviewedCount: 2
    });
    expect(result.auditLog[0]).toMatchObject({
      action: "assignment.submission.reviewed",
      entityType: "assignment",
      entityId: "assign_001",
      metadata: {
        submissionId: "sub_002",
        studentId: "student_002",
        score: 9,
        maxScore: 10,
        rubricCriteria: 3
      }
    });
  });

  it("supports returning reviewed work to students without rubric scores", () => {
    const result = runLocalStudentSubmissionReview({
      input: {
        submissionId: "sub_002",
        score: 4,
        maxScore: 10,
        feedback: "Revise and resubmit with the collection stage included.",
        returnToStudent: true
      },
      snapshot: snapshot(),
      auditLog: [],
      now,
      createAuditLogEntry: auditEntry
    });
    const submission = result.snapshot.studentSubmissions.find((item) => item.id === "sub_002");

    expect(submission).toMatchObject({
      status: "returned",
      score: 4,
      maxScore: 10,
      masteryBand: "developing",
      returnedAt: now,
      reviewedAt: now
    });
    expect(submission?.rubricScores).toBeUndefined();
  });

  it("rejects missing submissions and unknown rubric criteria", () => {
    expect(() =>
      runLocalStudentSubmissionReview({
        input: {
          submissionId: "missing_submission",
          score: 8,
          maxScore: 10,
          feedback: "No-op"
        },
        snapshot: snapshot(),
        auditLog: [],
        now,
        createAuditLogEntry: auditEntry
      })
    ).toThrow("Student submission was not found.");

    expect(() =>
      runLocalStudentSubmissionReview({
        input: {
          submissionId: "sub_002",
          score: 8,
          maxScore: 10,
          feedback: "No-op",
          rubricScores: [
            {
              criterionId: "missing_criterion",
              score: 2
            }
          ]
        },
        snapshot: snapshot(),
        auditLog: [],
        now,
        createAuditLogEntry: auditEntry
      })
    ).toThrow(EnterpriseApiError);
    expect(() =>
      runLocalStudentSubmissionReview({
        input: {
          submissionId: "sub_002",
          score: 8,
          maxScore: 10,
          feedback: "No-op",
          rubricScores: [
            {
              criterionId: "missing_criterion",
              score: 2
            }
          ]
        },
        snapshot: snapshot(),
        auditLog: [],
        now,
        createAuditLogEntry: auditEntry
      })
    ).toThrow("Rubric criterion was not found: missing_criterion");
  });
});
