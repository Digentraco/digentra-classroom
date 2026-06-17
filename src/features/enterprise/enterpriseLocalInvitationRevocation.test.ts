import { describe, expect, it } from "vitest";
import { runLocalInvitationRevocation } from "./enterpriseLocalInvitationRevocation";
import { enterpriseSnapshot } from "./mockEnterpriseData";
import type {
  AuditLogEntry,
  EnterpriseSnapshot
} from "./types";

const now = "2026-06-18T06:00:00.000Z";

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

describe("enterprise local invitation revocation", () => {
  it("revokes invitations and records audit evidence", () => {
    const result = runLocalInvitationRevocation({
      invitationId: "invite_curriculum_coach",
      snapshot: snapshot(),
      auditLog: [],
      now,
      createAuditLogEntry: auditEntry
    });
    const invitation = result.snapshot.invitations.find((item) => item.id === "invite_curriculum_coach");

    expect(invitation).toMatchObject({
      status: "revoked",
      revokedAt: now,
      revokedByName: enterpriseSnapshot.user.name
    });
    expect(result.auditLog[0]).toMatchObject({
      action: "invitation.revoked",
      entityType: "invitation",
      entityId: "invite_curriculum_coach"
    });
  });

  it("preserves invitations when the id is missing while still recording the request", () => {
    const baseSnapshot = snapshot();
    const result = runLocalInvitationRevocation({
      invitationId: "missing_invitation",
      snapshot: baseSnapshot,
      auditLog: [],
      now,
      createAuditLogEntry: auditEntry
    });

    expect(result.snapshot.invitations).toEqual(baseSnapshot.invitations);
    expect(result.auditLog[0].entityId).toBe("missing_invitation");
  });
});
