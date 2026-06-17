import { describe, expect, it } from "vitest";
import { enterpriseSnapshot } from "./mockEnterpriseData";
import {
  LocalEnterpriseSessionBlockedError,
  runLocalEnterpriseSsoSession
} from "./enterpriseLocalSsoSessions";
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

describe("enterprise local SSO sessions", () => {
  it("JIT provisions mapped staff and records SSO audit evidence", () => {
    const result = runLocalEnterpriseSsoSession({
      input: {
        email: "New.Admin@Northview.edu",
        name: "New Admin",
        claims: {
          groups: ["northview-admins"]
        },
        deviceName: "Chrome on macOS"
      },
      snapshot: snapshot(),
      auditLog: [],
      now,
      createAuditLogEntry: auditEntry
    });
    const teacher = result.snapshot.teachers.find((item) => item.email === "new.admin@northview.edu");

    expect(teacher).toMatchObject({
      name: "New Admin",
      roles: expect.arrayContaining(["school_admin", "teacher"]),
      status: "active",
      lastActiveAt: now
    });
    expect(result.session).toMatchObject({
      tenantId: enterpriseSnapshot.tenant.id,
      userId: teacher?.id,
      userName: "New Admin",
      userEmail: "new.admin@northview.edu",
      roles: expect.arrayContaining(["school_admin", "teacher"]),
      deviceName: "Chrome on macOS",
      status: "active",
      createdAt: now,
      lastSeenAt: now
    });
    expect(result.snapshot.sessions[0]).toBe(result.session);
    expect(result.ssoEvaluation).toMatchObject({
      email: "new.admin@northview.edu",
      allowed: true,
      matchedMappingIds: expect.arrayContaining([
        "sso_map_domain_northview_staff",
        "sso_map_group_northview_admins"
      ])
    });
    expect(result.auditLog.map((entry) => entry.action).slice(0, 2)).toEqual([
      "session.created",
      "sso.claims.evaluated"
    ]);
    expect(result.auditLog[0]).toMatchObject({
      entityType: "session",
      entityId: result.session.id,
      metadata: {
        source: "sso",
        jitProvisioned: true,
        matchedMappingCount: 2,
        assignedRoles: "teacher,school_admin"
      }
    });
  });

  it("updates existing active staff instead of duplicating teacher seats", () => {
    const initialSnapshot = snapshot();
    const initialTeacherCount = initialSnapshot.teachers.length;
    const result = runLocalEnterpriseSsoSession({
      input: {
        email: "marcus.hill@northview.edu",
        name: "Marcus Hill SSO",
        claims: {},
        deviceName: "Safari on iPad"
      },
      snapshot: initialSnapshot,
      auditLog: [],
      now,
      createAuditLogEntry: auditEntry
    });
    const teacher = result.snapshot.teachers.find((item) => item.id === "teacher_002");

    expect(result.snapshot.teachers).toHaveLength(initialTeacherCount);
    expect(teacher).toMatchObject({
      name: "Marcus Hill SSO",
      email: "marcus.hill@northview.edu",
      roles: ["teacher"],
      status: "active",
      lastActiveAt: now
    });
    expect(result.session).toMatchObject({
      userId: "teacher_002",
      userName: "Marcus Hill SSO",
      userEmail: "marcus.hill@northview.edu"
    });
    expect(result.auditLog[0]).toMatchObject({
      metadata: {
        jitProvisioned: false,
        matchedMappingCount: 1,
        assignedRoles: "teacher"
      }
    });
  });

  it("carries snapshot and audit evidence when SSO attempts are blocked", () => {
    const blockedSnapshot = {
      ...snapshot(),
      sso: {
        ...enterpriseSnapshot.sso,
        status: "not_connected" as const
      }
    };

    try {
      runLocalEnterpriseSsoSession({
        input: {
          email: "teacher@northview.edu",
          claims: {},
          deviceName: "Chrome on macOS"
        },
        snapshot: blockedSnapshot,
        auditLog: [],
        now,
        createAuditLogEntry: auditEntry
      });
      throw new Error("Expected SSO session creation to be blocked.");
    } catch (error) {
      expect(error).toBeInstanceOf(LocalEnterpriseSessionBlockedError);
      const blockedError = error as LocalEnterpriseSessionBlockedError;

      expect(blockedError.message).toBe("SSO provider is not connected.");
      expect(blockedError.snapshot.adminNotifications[0]).toMatchObject({
        category: "security",
        severity: "critical",
        title: "Session blocked for teacher",
        message: "SSO provider is not connected.",
        entityType: "session",
        entityId: "teacher@northview.edu",
        createdAt: now
      });
      expect(blockedError.auditLog[0]).toMatchObject({
        action: "session.blocked",
        entityType: "session",
        entityId: "teacher@northview.edu",
        metadata: {
          source: "sso",
          reason: "SSO provider is not connected.",
          roles: "teacher"
        }
      });
    }
  });
});
