import { describe, expect, it } from "vitest";
import { EnterpriseApiError } from "./enterpriseApiErrors";
import { runLocalUserRolesUpdate } from "./enterpriseLocalUserRolesUpdate";
import { enterpriseSnapshot } from "./mockEnterpriseData";
import {
  AuditLogEntry,
  EnterpriseSnapshot
} from "./types";

const now = "2026-06-17T11:00:00.000Z";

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

describe("enterprise local user roles update", () => {
  it("updates teacher roles and matching active sessions", () => {
    const result = runLocalUserRolesUpdate({
      input: {
        userId: "teacher_002",
        roles: ["teacher", "school_admin"]
      },
      snapshot: snapshot(),
      auditLog: [],
      createAuditLogEntry: auditEntry
    });

    expect(result.snapshot.teachers.find((teacher) => teacher.id === "teacher_002")).toMatchObject({
      roles: ["teacher", "school_admin"]
    });
    expect(result.snapshot.sessions.find((session) => session.id === "session_teacher_ipad")).toMatchObject({
      roles: ["teacher", "school_admin"]
    });
    expect(result.auditLog[0]).toMatchObject({
      action: "rbac.user_roles.updated",
      entityType: "teacher",
      entityId: "teacher_002",
      metadata: {
        roles: "teacher,school_admin"
      }
    });
  });

  it("updates owner roles and matching owner sessions", () => {
    const result = runLocalUserRolesUpdate({
      input: {
        userId: enterpriseSnapshot.user.id,
        roles: ["owner", "school_admin"]
      },
      snapshot: snapshot(),
      auditLog: [],
      createAuditLogEntry: auditEntry
    });

    expect(result.snapshot.user.roles).toEqual(["owner", "school_admin"]);
    expect(result.snapshot.sessions.find((session) => session.id === "session_owner_web")).toMatchObject({
      roles: ["owner", "school_admin"]
    });
  });

  it("rejects missing users without writing audit evidence", () => {
    expect(() =>
      runLocalUserRolesUpdate({
        input: {
          userId: "missing_user",
          roles: ["teacher"]
        },
        snapshot: snapshot(),
        auditLog: [],
        createAuditLogEntry: auditEntry
      })
    ).toThrow(EnterpriseApiError);
  });
});
