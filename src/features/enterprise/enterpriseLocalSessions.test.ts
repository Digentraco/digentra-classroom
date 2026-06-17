import { describe, expect, it } from "vitest";
import { enterpriseSnapshot } from "./mockEnterpriseData";
import { runLocalSessionRevocation } from "./enterpriseLocalSessions";
import type {
  AuditLogEntry,
  EnterpriseSnapshot
} from "./types";

const now = "2026-06-18T10:00:00.000Z";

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

describe("enterprise local sessions", () => {
  it("revokes matching sessions and records session audit evidence", () => {
    const result = runLocalSessionRevocation({
      sessionId: "session_teacher_ipad",
      snapshot: snapshot(),
      auditLog: [],
      now,
      createAuditLogEntry: auditEntry
    });

    expect(result.snapshot.sessions.find((session) => session.id === "session_teacher_ipad")).toMatchObject({
      id: "session_teacher_ipad",
      status: "revoked",
      revokedAt: now
    });
    const untouchedSession = result.snapshot.sessions.find((session) => session.id === "session_owner_web");

    expect(untouchedSession).toMatchObject({
      id: "session_owner_web",
      status: "active"
    });
    expect(untouchedSession).not.toHaveProperty("revokedAt");
    expect(result.auditLog[0]).toMatchObject({
      action: "session.revoked",
      entityType: "session",
      entityId: "session_teacher_ipad"
    });
  });

  it("preserves session state and still records audit evidence for unknown session ids", () => {
    const baseSnapshot = snapshot();
    const previousAudit = auditEntry("workspace.mode.updated", "workspace", enterpriseSnapshot.user.id);
    const result = runLocalSessionRevocation({
      sessionId: "missing_session",
      snapshot: baseSnapshot,
      auditLog: [previousAudit],
      now,
      createAuditLogEntry: auditEntry
    });

    expect(result.snapshot.sessions).toEqual(baseSnapshot.sessions);
    expect(result.auditLog.map((entry) => entry.action)).toEqual([
      "session.revoked",
      "workspace.mode.updated"
    ]);
    expect(result.auditLog[0]).toMatchObject({
      entityId: "missing_session"
    });
  });
});
