import { describe, expect, it } from "vitest";
import { EnterpriseApiError } from "./enterpriseApiErrors";
import { runLocalStudentAssignmentRead } from "./enterpriseLocalStudentAssignments";
import { enterpriseSnapshot } from "./mockEnterpriseData";
import type {
  AuditLogEntry,
  EnterpriseSnapshot
} from "./types";

const now = "2026-06-17T19:00:00.000Z";

function snapshot(): EnterpriseSnapshot {
  return structuredClone(enterpriseSnapshot);
}

function createAuditLogEntry(
  action: AuditLogEntry["action"],
  entityType: AuditLogEntry["entityType"],
  entityId?: string,
  metadata?: AuditLogEntry["metadata"]
): AuditLogEntry {
  return {
    id: `audit_${action}`,
    tenantId: enterpriseSnapshot.tenant.id,
    actorId: "student_actor_test",
    actorName: "Student Access",
    actorRoles: ["student"],
    action,
    entityType,
    entityId,
    createdAt: now,
    metadata
  };
}

describe("enterprise local student assignments", () => {
  it("returns visible assignments for an active student and records audit evidence", () => {
    const baseSnapshot = snapshot();
    const result = runLocalStudentAssignmentRead({
      studentId: "student_001",
      snapshot: baseSnapshot,
      auditLog: [],
      createAuditLogEntry
    });

    expect(result.assignments.length).toBeGreaterThan(0);
    expect(result.assignments.every((assignment) => assignment.studentVisible)).toBe(true);
    expect(result.assignments.every((assignment) => assignment.classroomId === "class_004")).toBe(true);
    expect(result.auditLog[0]).toMatchObject({
      action: "student.assignments.read",
      entityType: "student",
      entityId: "student_001",
      metadata: {
        classroomId: "class_004",
        organizationUnitId: "org_school_northview_elementary"
      }
    });
  });

  it("rejects reads when student self-access is disabled", () => {
    const baseSnapshot = {
      ...snapshot(),
      securityPolicy: {
        ...snapshot().securityPolicy,
        allowStudentSelfAccess: false
      }
    };

    expect(() =>
      runLocalStudentAssignmentRead({
        studentId: "student_001",
        snapshot: baseSnapshot,
        auditLog: [],
        createAuditLogEntry
      })
    ).toThrow(new EnterpriseApiError("Student self-access is disabled for this tenant."));
  });

  it("rejects unknown student accounts", () => {
    expect(() =>
      runLocalStudentAssignmentRead({
        studentId: "missing_student",
        snapshot: snapshot(),
        auditLog: [],
        createAuditLogEntry
      })
    ).toThrow(new EnterpriseApiError("Student account was not found."));
  });

  it("rejects inactive student accounts", () => {
    const baseSnapshot = snapshot();
    baseSnapshot.students = baseSnapshot.students.map((student) =>
      student.id === "student_001"
        ? {
            ...student,
            status: "suspended"
          }
        : student
    );

    expect(() =>
      runLocalStudentAssignmentRead({
        studentId: "student_001",
        snapshot: baseSnapshot,
        auditLog: [],
        createAuditLogEntry
      })
    ).toThrow(new EnterpriseApiError("Student account is not active."));
  });
});
