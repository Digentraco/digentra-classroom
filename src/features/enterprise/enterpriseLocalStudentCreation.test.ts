import { describe, expect, it } from "vitest";
import { recomputeApprovalQueue } from "./enterpriseLocalLaunchReadiness";
import { runLocalStudentCreation } from "./enterpriseLocalStudentCreation";
import { enterpriseSnapshot } from "./mockEnterpriseData";
import type {
  AuditLogEntry,
  EnterpriseSnapshot
} from "./types";

const now = "2026-06-17T23:00:00.000Z";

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

describe("enterprise local student creation", () => {
  it("creates active students and updates classroom counts with audit evidence", () => {
    const baseSnapshot = snapshot();
    const classroom = baseSnapshot.classrooms.find((item) => item.id === "class_004");
    const assignmentCount = baseSnapshot.assignments.filter(
      (assignment) => assignment.classroomId === "class_004"
    ).length;
    const result = runLocalStudentCreation({
      input: {
        name: "  Ada Lovelace  ",
        gradeLevel: "Grade 4",
        classroomId: "class_004",
        organizationUnitId: "org_school_northview_elementary"
      },
      snapshot: baseSnapshot,
      auditLog: [],
      studentId: "student_created_test",
      createAuditLogEntry: auditEntry,
      recomputeSnapshot: recomputeApprovalQueue
    });

    expect(result.student).toMatchObject({
      id: "student_created_test",
      tenantId: baseSnapshot.tenant.id,
      name: "Ada Lovelace",
      gradeLevel: "Grade 4",
      classroomId: "class_004",
      organizationUnitId: "org_school_northview_elementary",
      status: "active",
      activeAssignments: assignmentCount
    });
    expect(result.snapshot.students[0]).toEqual(result.student);
    expect(result.snapshot.classrooms.find((item) => item.id === "class_004")?.studentCount).toBe(
      (classroom?.studentCount ?? 0) + 1
    );
    expect(result.auditLog[0]).toMatchObject({
      action: "student.created",
      entityType: "student",
      entityId: "student_created_test",
      metadata: {
        classroomId: "class_004",
        gradeLevel: "Grade 4",
        organizationUnitId: "org_school_northview_elementary"
      }
    });
  });

  it("preserves classroom counts when the classroom id is unknown", () => {
    const baseSnapshot = snapshot();
    const result = runLocalStudentCreation({
      input: {
        name: "Missing Classroom",
        gradeLevel: "Grade 4",
        classroomId: "missing_classroom"
      },
      snapshot: baseSnapshot,
      auditLog: [],
      studentId: "student_missing_classroom_test",
      createAuditLogEntry: auditEntry,
      recomputeSnapshot: recomputeApprovalQueue
    });

    expect(result.student.activeAssignments).toBe(0);
    expect(result.snapshot.classrooms).toEqual(baseSnapshot.classrooms);
  });
});
