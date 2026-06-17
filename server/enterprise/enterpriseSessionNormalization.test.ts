import { describe, expect, it } from "vitest";
import type {
  EnterpriseSession,
  EnterpriseUser,
  StudentAccount,
  TeacherSeat
} from "../../src/features/enterprise/types";
import { normalizeEnterpriseSessions } from "./enterpriseSessionNormalization";

function session(overrides: Partial<EnterpriseSession> = {}): EnterpriseSession {
  return {
    createdAt: "2026-06-15T08:00:00.000Z",
    deviceName: "Chrome on macOS",
    expiresAt: "2026-06-16T08:00:00.000Z",
    id: "session_unit",
    ipAddress: "203.0.113.10",
    lastSeenAt: "2026-06-15T09:00:00.000Z",
    roles: ["teacher"],
    status: "active",
    tenantId: undefined,
    userId: "teacher_unit",
    userName: "Stale Name",
    ...overrides
  };
}

function user(overrides: Partial<EnterpriseUser> = {}): EnterpriseUser {
  return {
    email: "owner@district.example",
    id: "owner_unit",
    mode: "teacher",
    name: "Owner Unit",
    roles: ["owner"],
    tenantId: "tenant_unit",
    ...overrides
  };
}

function teacher(overrides: Partial<TeacherSeat> = {}): TeacherSeat {
  return {
    email: "teacher@district.example",
    id: "teacher_unit",
    lastActiveAt: "2026-06-01T00:00:00.000Z",
    name: "Teacher Unit",
    resourcesCreated: 3,
    roles: ["school_admin"],
    status: "active",
    tenantId: "tenant_unit",
    ...overrides
  };
}

function student(overrides: Partial<StudentAccount> = {}): StudentAccount {
  return {
    activeAssignments: 2,
    classroomId: "classroom_unit",
    gradeLevel: "Grade 4",
    id: "student_unit",
    name: "Student Unit",
    status: "active",
    tenantId: "tenant_unit",
    ...overrides
  };
}

describe("enterprise session normalization", () => {
  it("refreshes owner session identity from the active enterprise user", () => {
    const [normalized] = normalizeEnterpriseSessions(
      [
        session({
          userId: "owner_unit",
          userName: "Old Owner"
        })
      ],
      {
        user: user()
      },
      {
        tenantId: "tenant_unit"
      }
    );

    expect(normalized.tenantId).toBe("tenant_unit");
    expect(normalized.userName).toBe("Owner Unit");
    expect(normalized.userEmail).toBe("owner@district.example");
    expect(normalized.roles).toEqual(["owner"]);
  });

  it("refreshes teacher and student sessions without changing existing session status", () => {
    const normalized = normalizeEnterpriseSessions(
      [
        session(),
        session({
          id: "session_student",
          status: "revoked",
          userId: "student_unit"
        })
      ],
      {
        students: [student()],
        teachers: [teacher()]
      },
      {
        tenantId: "tenant_unit"
      }
    );

    expect(normalized[0]).toMatchObject({
      roles: ["school_admin"],
      status: "active",
      tenantId: "tenant_unit",
      userEmail: "teacher@district.example",
      userName: "Teacher Unit"
    });
    expect(normalized[1]).toMatchObject({
      roles: ["student"],
      status: "revoked",
      tenantId: "tenant_unit",
      userId: "student_unit",
      userName: "Student Unit"
    });
  });

  it("uses fallback sessions when no session override is supplied", () => {
    const [normalized] = normalizeEnterpriseSessions(
      undefined,
      {
        teachers: [teacher()]
      },
      {
        fallbackSessions: [session()],
        tenantId: "tenant_unit"
      }
    );

    expect(normalized.userName).toBe("Teacher Unit");
    expect(normalized.tenantId).toBe("tenant_unit");
  });
});
