import { describe, expect, it } from "vitest";
import { EnterpriseApiError } from "./enterpriseApiErrors";
import { enterpriseSnapshot } from "./mockEnterpriseData";
import { runLocalEnterpriseUserDeprovisioning } from "./enterpriseLocalUserDeprovisioning";
import {
  AuditLogEntry,
  EnterpriseSnapshot
} from "./types";

const now = "2026-06-16T12:00:00.000Z";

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

describe("enterprise local user deprovisioning", () => {
  it("deprovisions a teacher, revokes sessions, and records audit evidence", () => {
    const result = runLocalEnterpriseUserDeprovisioning({
      input: {
        userId: "teacher_002",
        userType: "teacher",
        reason: "District offboarding request"
      },
      snapshot: snapshot(),
      auditLog: [],
      now,
      createAuditLogEntry: auditEntry
    });
    const teacher = result.snapshot.teachers.find((item) => item.id === "teacher_002");
    const session = result.snapshot.sessions.find((item) => item.id === "session_teacher_ipad");
    const notification = result.snapshot.adminNotifications.find((item) => item.id === result.notificationId);

    expect(result).toMatchObject({
      userId: "teacher_002",
      userType: "teacher",
      revokedSessionIds: ["session_teacher_ipad"],
      affectedAssignmentIds: ["assign_002"]
    });
    expect(teacher).toMatchObject({
      status: "deprovisioned",
      deprovisionedAt: now,
      deprovisionedByName: enterpriseSnapshot.user.name,
      deprovisionReason: "District offboarding request"
    });
    expect(session).toMatchObject({
      status: "revoked",
      revokedAt: now
    });
    expect(notification).toMatchObject({
      category: "security",
      severity: "warning",
      title: "Teacher deprovisioned",
      entityType: "teacher",
      entityId: "teacher_002"
    });
    expect(result.auditLog.map((entry) => entry.action).slice(0, 2)).toEqual([
      "teacher.deprovisioned",
      "session.revoked"
    ]);
    expect(result.auditLog[0]).toMatchObject({
      entityType: "teacher",
      entityId: "teacher_002",
      metadata: {
        reason: "District offboarding request",
        revokedSessionCount: 1,
        affectedAssignmentCount: 1,
        notificationId: result.notificationId
      }
    });
  });

  it("deprovisions a student, blocks assignment access, and decrements classroom count", () => {
    const initialSnapshot = snapshot();
    initialSnapshot.sessions = [
      {
        id: "session_student_001",
        tenantId: enterpriseSnapshot.tenant.id,
        userId: "student_001",
        userName: "Maya K.",
        userEmail: "maya.k@northview.edu",
        roles: ["student"],
        deviceName: "Chrome on Chromebook",
        ipAddress: "192.168.1.41",
        status: "active",
        createdAt: "2026-06-16T08:00:00.000Z",
        lastSeenAt: "2026-06-16T11:30:00.000Z",
        expiresAt: "2026-06-17T08:00:00.000Z"
      },
      ...initialSnapshot.sessions
    ];

    const result = runLocalEnterpriseUserDeprovisioning({
      input: {
        userId: "student_001",
        userType: "student",
        reason: "Guardian data deletion request"
      },
      snapshot: initialSnapshot,
      auditLog: [],
      now,
      createAuditLogEntry: auditEntry
    });
    const student = result.snapshot.students.find((item) => item.id === "student_001");
    const classroom = result.snapshot.classrooms.find((item) => item.id === "class_004");
    const session = result.snapshot.sessions.find((item) => item.id === "session_student_001");

    expect(result).toMatchObject({
      userId: "student_001",
      userType: "student",
      revokedSessionIds: ["session_student_001"],
      affectedAssignmentIds: ["assign_001"]
    });
    expect(student).toMatchObject({
      status: "deprovisioned",
      activeAssignments: 0,
      deprovisionedAt: now,
      deprovisionedByName: enterpriseSnapshot.user.name,
      deprovisionReason: "Guardian data deletion request"
    });
    expect(classroom?.studentCount).toBe(25);
    expect(session).toMatchObject({
      status: "revoked",
      revokedAt: now
    });
    expect(result.snapshot.adminNotifications[0]).toMatchObject({
      category: "security",
      severity: "info",
      title: "Student deprovisioned",
      entityType: "student",
      entityId: "student_001"
    });
    expect(result.auditLog[0]).toMatchObject({
      action: "student.deprovisioned",
      entityId: "student_001",
      metadata: {
        reason: "Guardian data deletion request",
        classroomId: "class_004",
        revokedSessionCount: 1,
        affectedAssignmentCount: 1
      }
    });
  });

  it("rejects empty reasons, missing users, and already deprovisioned accounts", () => {
    expect(() =>
      runLocalEnterpriseUserDeprovisioning({
        input: {
          userId: "teacher_002",
          userType: "teacher",
          reason: "   "
        },
        snapshot: snapshot(),
        auditLog: [],
        now,
        createAuditLogEntry: auditEntry
      })
    ).toThrow("Deprovision reason is required.");

    expect(() =>
      runLocalEnterpriseUserDeprovisioning({
        input: {
          userId: "missing_teacher",
          userType: "teacher",
          reason: "No matching account"
        },
        snapshot: snapshot(),
        auditLog: [],
        now,
        createAuditLogEntry: auditEntry
      })
    ).toThrow("Teacher seat was not found.");

    const alreadyDeprovisioned = snapshot();
    alreadyDeprovisioned.students = alreadyDeprovisioned.students.map((student) =>
      student.id === "student_001"
        ? {
            ...student,
            status: "deprovisioned"
          }
        : student
    );

    expect(() =>
      runLocalEnterpriseUserDeprovisioning({
        input: {
          userId: "student_001",
          userType: "student",
          reason: "Duplicate request"
        },
        snapshot: alreadyDeprovisioned,
        auditLog: [],
        now,
        createAuditLogEntry: auditEntry
      })
    ).toThrow(EnterpriseApiError);
    expect(() =>
      runLocalEnterpriseUserDeprovisioning({
        input: {
          userId: "student_001",
          userType: "student",
          reason: "Duplicate request"
        },
        snapshot: alreadyDeprovisioned,
        auditLog: [],
        now,
        createAuditLogEntry: auditEntry
      })
    ).toThrow("Student account is already deprovisioned.");
  });
});
