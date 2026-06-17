import { describe, expect, it } from "vitest";
import { EnterpriseApiError } from "./enterpriseApiErrors";
import { runLocalStudentSubmissionCreation } from "./enterpriseLocalStudentSubmissionCreation";
import { enterpriseSnapshot } from "./mockEnterpriseData";
import {
  AuditLogEntry,
  EnterpriseSnapshot
} from "./types";

const now = "2026-06-16T19:00:00.000Z";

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

describe("enterprise local student submission creation", () => {
  it("creates new submissions for active students on delivered visible assignments", () => {
    const baseSnapshot = snapshot();
    baseSnapshot.students = [
      {
        ...baseSnapshot.students[0],
        id: "student_new_submission",
        name: "New Student",
        activeAssignments: 1
      },
      ...baseSnapshot.students
    ];

    const result = runLocalStudentSubmissionCreation({
      input: {
        assignmentId: "assign_001",
        studentId: "student_new_submission",
        responseText: "  The sun warms water, which evaporates and later falls as precipitation.  "
      },
      snapshot: baseSnapshot,
      auditLog: [],
      now,
      submissionId: "sub_student_002_water_cycle",
      createAuditLogEntry: auditEntry
    });
    const assignment = result.snapshot.assignments.find((item) => item.id === "assign_001");

    expect(result.submission).toMatchObject({
      id: "sub_student_002_water_cycle",
      tenantId: enterpriseSnapshot.tenant.id,
      assignmentId: "assign_001",
      studentId: "student_new_submission",
      studentName: "New Student",
      classroomId: "class_004",
      status: "submitted",
      responseText: "The sun warms water, which evaporates and later falls as precipitation.",
      submittedAt: now,
      maxScore: 10
    });
    expect(result.snapshot.studentSubmissions[0]).toEqual(result.submission);
    expect(assignment).toMatchObject({
      submittedCount: 3,
      reviewedCount: 1
    });
    expect(result.auditLog[0]).toMatchObject({
      action: "assignment.submission.created",
      entityType: "assignment",
      entityId: "assign_001",
      metadata: {
        submissionId: "sub_student_002_water_cycle",
        studentId: "student_new_submission"
      }
    });
  });

  it("reopens existing reviewed submissions and clears review-only fields", () => {
    const result = runLocalStudentSubmissionCreation({
      input: {
        assignmentId: "assign_001",
        studentId: "student_001",
        responseText: "My revised response includes evaporation, condensation, and precipitation."
      },
      snapshot: snapshot(),
      auditLog: [],
      now,
      createAuditLogEntry: auditEntry
    });
    const submission = result.snapshot.studentSubmissions.find((item) => item.id === "sub_001");

    expect(result.submission.id).toBe("sub_001");
    expect(submission).toMatchObject({
      id: "sub_001",
      status: "submitted",
      responseText: "My revised response includes evaporation, condensation, and precipitation.",
      submittedAt: now
    });
    expect(submission?.reviewedAt).toBeUndefined();
    expect(submission?.reviewedById).toBeUndefined();
    expect(submission?.score).toBeUndefined();
    expect(submission?.masteryBand).toBeUndefined();
    expect(submission?.feedback).toBeUndefined();
  });

  it("rejects missing inputs, inactive students, and closed assignments", () => {
    expect(() =>
      runLocalStudentSubmissionCreation({
        input: {
          assignmentId: "missing_assignment",
          studentId: "student_001",
          responseText: "Answer"
        },
        snapshot: snapshot(),
        auditLog: [],
        now,
        createAuditLogEntry: auditEntry
      })
    ).toThrow(EnterpriseApiError);

    const inactiveSnapshot = snapshot();
    inactiveSnapshot.students = [
      {
        ...inactiveSnapshot.students[0],
        status: "suspended"
      }
    ];

    expect(() =>
      runLocalStudentSubmissionCreation({
        input: {
          assignmentId: "assign_001",
          studentId: "student_001",
          responseText: "Answer"
        },
        snapshot: inactiveSnapshot,
        auditLog: [],
        now,
        createAuditLogEntry: auditEntry
      })
    ).toThrow("Student account is not active.");

    const closedAssignmentSnapshot = snapshot();
    closedAssignmentSnapshot.assignments = [
      {
        ...closedAssignmentSnapshot.assignments[0],
        studentVisible: false,
        deliveryStatus: "closed"
      }
    ];

    expect(() =>
      runLocalStudentSubmissionCreation({
        input: {
          assignmentId: "assign_001",
          studentId: "student_001",
          responseText: "Answer"
        },
        snapshot: closedAssignmentSnapshot,
        auditLog: [],
        now,
        createAuditLogEntry: auditEntry
      })
    ).toThrow("Assignment is not open for student submissions.");
  });
});
