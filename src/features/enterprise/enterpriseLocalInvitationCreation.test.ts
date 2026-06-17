import { describe, expect, it } from "vitest";
import { runLocalInvitationCreation } from "./enterpriseLocalInvitationCreation";
import { enterpriseSnapshot } from "./mockEnterpriseData";
import type {
  AuditLogEntry,
  EnterpriseSnapshot
} from "./types";

const now = "2026-06-18T00:00:00.000Z";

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

describe("enterprise local invitation creation", () => {
  it("creates pending invitations with normalized email, token preview, and expiry", () => {
    const baseSnapshot = snapshot();
    const result = runLocalInvitationCreation({
      input: {
        email: "  Teacher@Northview.edu ",
        name: "  New Teacher  ",
        roles: ["teacher", "school_admin"],
        organizationUnitId: "org_school_northview_elementary",
        expiresInDays: 7
      },
      snapshot: baseSnapshot,
      auditLog: [],
      now,
      invitationId: "invite_test",
      tokenPreview: "ABCDEFGH",
      createAuditLogEntry: auditEntry
    });

    expect(result.invitation).toMatchObject({
      id: "invite_test",
      tenantId: baseSnapshot.tenant.id,
      email: "teacher@northview.edu",
      name: "New Teacher",
      roles: ["teacher", "school_admin"],
      organizationUnitId: "org_school_northview_elementary",
      status: "pending",
      tokenPreview: "ABCDEFGH",
      invitedById: baseSnapshot.user.id,
      invitedByName: baseSnapshot.user.name,
      createdAt: now,
      expiresAt: "2026-06-25T00:00:00.000Z"
    });
    expect(result.snapshot.invitations[0]).toBe(result.invitation);
  });

  it("records invitation audit evidence before existing audit entries", () => {
    const baseSnapshot = snapshot();
    const previousAudit = auditEntry("data.export.requested", "data_export", "export_test");
    const result = runLocalInvitationCreation({
      input: {
        email: "admin@northview.edu",
        roles: ["school_admin"],
        expiresInDays: 1
      },
      snapshot: baseSnapshot,
      auditLog: [previousAudit],
      now,
      invitationId: "invite_audit_test",
      tokenPreview: "HGFEDCBA",
      createAuditLogEntry: auditEntry
    });

    expect(result.auditLog.map((entry) => entry.action)).toEqual([
      "invitation.created",
      "data.export.requested"
    ]);
    expect(result.auditLog[0]).toMatchObject({
      entityType: "invitation",
      entityId: "invite_audit_test",
      metadata: {
        email: "admin@northview.edu",
        roles: "school_admin"
      }
    });
  });
});
