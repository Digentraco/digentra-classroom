import { describe, expect, it } from "vitest";
import { EnterpriseApiError } from "./enterpriseApiErrors";
import {
  LocalDemoSessionBlockedError,
  runLocalDemoSession
} from "./enterpriseLocalDemoSession";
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

describe("enterprise local demo session", () => {
  it("creates staff demo sessions with deterministic expiry and audit evidence", () => {
    const result = runLocalDemoSession({
      input: {
        userId: "teacher_001",
        deviceName: "Chrome on Mac"
      },
      snapshot: snapshot(),
      auditLog: [],
      now,
      sessionId: "session_demo_teacher_001",
      createAuditLogEntry: auditEntry
    });

    expect(result.session).toMatchObject({
      id: "session_demo_teacher_001",
      tenantId: enterpriseSnapshot.tenant.id,
      userId: "teacher_001",
      userName: "Aylin Demir",
      userEmail: "aylin.demir@northview.edu",
      roles: ["teacher", "reviewer"],
      deviceName: "Chrome on Mac",
      status: "active",
      createdAt: now,
      lastSeenAt: now,
      expiresAt: "2026-06-17T21:00:00.000Z"
    });
    expect(result.snapshot.sessions[0]).toEqual(result.session);
    expect(result.auditLog[0]).toMatchObject({
      action: "session.created",
      entityType: "session",
      entityId: "session_demo_teacher_001",
      metadata: {
        demo: true
      }
    });
  });

  it("creates active student demo sessions without staff email fields", () => {
    const result = runLocalDemoSession({
      input: {
        userId: "student_001",
        deviceName: "Student iPad"
      },
      snapshot: snapshot(),
      auditLog: [],
      now,
      sessionId: "session_demo_student_001",
      createAuditLogEntry: auditEntry
    });

    expect(result.session).toMatchObject({
      id: "session_demo_student_001",
      userId: "student_001",
      userName: "Maya K.",
      roles: ["student"],
      deviceName: "Student iPad"
    });
    expect(result.session.userEmail).toBeUndefined();
  });

  it("preserves blocked-session snapshot and audit evidence in the thrown error", () => {
    const baseSnapshot = snapshot();
    baseSnapshot.securityPolicy = {
      ...baseSnapshot.securityPolicy,
      allowedEmailDomains: ["different.edu"]
    };

    expect(() =>
      runLocalDemoSession({
        input: {
          userId: "teacher_001",
          deviceName: "Chrome on Mac"
        },
        snapshot: baseSnapshot,
        auditLog: [],
        now,
        createAuditLogEntry: auditEntry
      })
    ).toThrow(LocalDemoSessionBlockedError);

    try {
      runLocalDemoSession({
        input: {
          userId: "teacher_001",
          deviceName: "Chrome on Mac"
        },
        snapshot: baseSnapshot,
        auditLog: [],
        now,
        createAuditLogEntry: auditEntry
      });
    } catch (error) {
      expect(error).toBeInstanceOf(LocalDemoSessionBlockedError);

      if (error instanceof LocalDemoSessionBlockedError) {
        expect(error.message).toBe("Staff email domain is not allowed for this tenant.");
        expect(error.snapshot.adminNotifications[0]).toMatchObject({
          category: "security",
          severity: "critical",
          title: "Session blocked for Aylin Demir",
          message: "Staff email domain is not allowed for this tenant.",
          entityType: "session",
          entityId: "teacher_001",
          createdAt: now
        });
        expect(error.auditLog[0]).toMatchObject({
          action: "session.blocked",
          entityType: "session",
          entityId: "teacher_001",
          metadata: {
            source: "demo",
            reason: "Staff email domain is not allowed for this tenant.",
            roles: "teacher,reviewer"
          }
        });
      }
    }
  });

  it("rejects missing users, inactive staff, and inactive students", () => {
    expect(() =>
      runLocalDemoSession({
        input: {
          userId: "missing_user",
          deviceName: "Chrome"
        },
        snapshot: snapshot(),
        auditLog: [],
        now,
        createAuditLogEntry: auditEntry
      })
    ).toThrow("User was not found.");

    const inactiveStaffSnapshot = snapshot();
    inactiveStaffSnapshot.teachers = [
      {
        ...inactiveStaffSnapshot.teachers[0],
        status: "deprovisioned"
      }
    ];

    expect(() =>
      runLocalDemoSession({
        input: {
          userId: "teacher_001",
          deviceName: "Chrome"
        },
        snapshot: inactiveStaffSnapshot,
        auditLog: [],
        now,
        createAuditLogEntry: auditEntry
      })
    ).toThrow(EnterpriseApiError);

    const inactiveStudentSnapshot = snapshot();
    inactiveStudentSnapshot.students = [
      {
        ...inactiveStudentSnapshot.students[0],
        status: "suspended"
      }
    ];

    expect(() =>
      runLocalDemoSession({
        input: {
          userId: "student_001",
          deviceName: "iPad"
        },
        snapshot: inactiveStudentSnapshot,
        auditLog: [],
        now,
        createAuditLogEntry: auditEntry
      })
    ).toThrow("Only active students can create a session.");
  });
});
