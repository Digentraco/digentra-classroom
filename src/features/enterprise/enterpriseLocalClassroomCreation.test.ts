import { describe, expect, it } from "vitest";
import { runLocalClassroomCreation } from "./enterpriseLocalClassroomCreation";
import { enterpriseSnapshot } from "./mockEnterpriseData";
import type {
  AuditLogEntry,
  EnterpriseSnapshot
} from "./types";

const now = "2026-06-18T03:00:00.000Z";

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

describe("enterprise local classroom creation", () => {
  it("creates classrooms with trimmed names and audit evidence", () => {
    const baseSnapshot = snapshot();
    const result = runLocalClassroomCreation({
      input: {
        name: "  Grade 6 Humanities  ",
        gradeLevel: "Grade 6",
        teacherId: "teacher_001",
        studentCount: 18,
        subjectFocus: ["history", "english_language_arts"]
      },
      snapshot: baseSnapshot,
      auditLog: [],
      classroomId: "class_created_test",
      createAuditLogEntry: auditEntry
    });

    expect(result.classroom).toMatchObject({
      id: "class_created_test",
      tenantId: baseSnapshot.tenant.id,
      name: "Grade 6 Humanities",
      gradeLevel: "Grade 6",
      teacherId: "teacher_001",
      studentCount: 18,
      subjectFocus: ["history", "english_language_arts"]
    });
    expect(result.snapshot.classrooms[0]).toEqual(result.classroom);
    expect(result.auditLog[0]).toMatchObject({
      action: "classroom.created",
      entityType: "classroom",
      entityId: "class_created_test",
      metadata: {
        teacherId: "teacher_001",
        gradeLevel: "Grade 6"
      }
    });
  });

  it("defaults student count to zero and preserves existing audit entries", () => {
    const previousAudit = auditEntry("data.export.requested", "data_export", "export_test");
    const result = runLocalClassroomCreation({
      input: {
        name: "Grade 2 Science",
        gradeLevel: "Grade 2",
        teacherId: "teacher_002",
        subjectFocus: ["science"]
      },
      snapshot: snapshot(),
      auditLog: [previousAudit],
      classroomId: "class_default_count_test",
      createAuditLogEntry: auditEntry
    });

    expect(result.classroom.studentCount).toBe(0);
    expect(result.auditLog.map((entry) => entry.action)).toEqual([
      "classroom.created",
      "data.export.requested"
    ]);
  });
});
