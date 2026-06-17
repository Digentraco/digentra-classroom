import { describe, expect, it } from "vitest";
import { EnterpriseApiError } from "./enterpriseApiErrors";
import {
  LocalInvitationSessionBlockedError,
  runLocalInvitationAcceptance
} from "./enterpriseLocalInvitationAcceptance";
import { enterpriseSnapshot } from "./mockEnterpriseData";
import {
  AuditLogEntry,
  EnterpriseInvitation,
  EnterpriseSnapshot
} from "./types";

const now = "2026-06-16T20:00:00.000Z";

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

function existingTeacherInvitation(): EnterpriseInvitation {
  return {
    id: "invite_existing_teacher",
    tenantId: enterpriseSnapshot.tenant.id,
    email: "marcus.hill@northview.edu",
    name: "Marcus Hill Coach",
    roles: ["teacher", "reviewer"],
    organizationUnitId: "org_school_northview_middle",
    status: "pending",
    tokenPreview: "MARCUS26",
    invitedById: enterpriseSnapshot.user.id,
    invitedByName: enterpriseSnapshot.user.name,
    createdAt: "2026-06-15T12:00:00.000Z",
    expiresAt: "2026-06-22T12:00:00.000Z"
  };
}

describe("enterprise local invitation acceptance", () => {
  it("accepts pending invitations, provisions staff, creates a session, and records audit evidence", () => {
    const result = runLocalInvitationAcceptance({
      input: {
        invitationId: "invite_curriculum_coach",
        acceptanceCode: " nora2026 ",
        deviceName: "Chrome on macOS"
      },
      snapshot: snapshot(),
      auditLog: [],
      now,
      teacherId: "teacher_invited_nora",
      createAuditLogEntry: auditEntry
    });
    const invitation = result.snapshot.invitations.find((item) => item.id === "invite_curriculum_coach");
    const teacher = result.snapshot.teachers.find((item) => item.id === "teacher_invited_nora");

    expect(invitation).toMatchObject({
      status: "accepted",
      acceptedAt: now,
      acceptedByUserId: "teacher_invited_nora"
    });
    expect(teacher).toMatchObject({
      tenantId: enterpriseSnapshot.tenant.id,
      name: "Nora Patel",
      email: "nora.patel@northview.edu",
      roles: ["teacher", "reviewer"],
      organizationUnitId: "org_school_northview_elementary",
      status: "active",
      resourcesCreated: 0,
      lastActiveAt: now
    });
    expect(result.session).toMatchObject({
      tenantId: enterpriseSnapshot.tenant.id,
      userId: "teacher_invited_nora",
      userName: "Nora Patel",
      userEmail: "nora.patel@northview.edu",
      roles: ["teacher", "reviewer"],
      deviceName: "Chrome on macOS",
      status: "active",
      createdAt: now,
      lastSeenAt: now
    });
    expect(result.snapshot.sessions[0]).toBe(result.session);
    expect(result.auditLog.map((entry) => entry.action).slice(0, 2)).toEqual([
      "session.created",
      "invitation.accepted"
    ]);
  });

  it("reactivates matching existing teachers without adding a duplicate seat", () => {
    const baseSnapshot = snapshot();
    baseSnapshot.invitations = [existingTeacherInvitation(), ...baseSnapshot.invitations];
    const initialTeacherCount = baseSnapshot.teachers.length;
    const result = runLocalInvitationAcceptance({
      input: {
        invitationId: "invite_existing_teacher",
        acceptanceCode: "MARCUS26",
        deviceName: "Safari on iPad"
      },
      snapshot: baseSnapshot,
      auditLog: [],
      now,
      createAuditLogEntry: auditEntry
    });
    const teacher = result.snapshot.teachers.find((item) => item.id === "teacher_002");

    expect(result.snapshot.teachers).toHaveLength(initialTeacherCount);
    expect(teacher).toMatchObject({
      name: "Marcus Hill Coach",
      email: "marcus.hill@northview.edu",
      roles: ["teacher", "reviewer"],
      organizationUnitId: "org_school_northview_middle",
      status: "active",
      lastActiveAt: now
    });
    expect(result.session).toMatchObject({
      userId: "teacher_002",
      userName: "Marcus Hill Coach",
      deviceName: "Safari on iPad"
    });
  });

  it("rejects invalid invitation attempts", () => {
    expect(() =>
      runLocalInvitationAcceptance({
        input: {
          invitationId: "missing_invite",
          acceptanceCode: "NORA2026",
          deviceName: "Chrome"
        },
        snapshot: snapshot(),
        auditLog: [],
        now,
        createAuditLogEntry: auditEntry
      })
    ).toThrow("Pending invitation is required.");

    expect(() =>
      runLocalInvitationAcceptance({
        input: {
          invitationId: "invite_curriculum_coach",
          acceptanceCode: "WRONG",
          deviceName: "Chrome"
        },
        snapshot: snapshot(),
        auditLog: [],
        now,
        createAuditLogEntry: auditEntry
      })
    ).toThrow(EnterpriseApiError);
    expect(() =>
      runLocalInvitationAcceptance({
        input: {
          invitationId: "invite_curriculum_coach",
          acceptanceCode: "WRONG",
          deviceName: "Chrome"
        },
        snapshot: snapshot(),
        auditLog: [],
        now,
        createAuditLogEntry: auditEntry
      })
    ).toThrow("Invitation code is invalid.");
  });

  it("carries snapshot and audit evidence when invitation sessions are blocked", () => {
    const blockedSnapshot = {
      ...snapshot(),
      sso: {
        ...enterpriseSnapshot.sso,
        status: "not_connected" as const
      }
    };

    try {
      runLocalInvitationAcceptance({
        input: {
          invitationId: "invite_curriculum_coach",
          acceptanceCode: "NORA2026",
          deviceName: "Chrome on macOS"
        },
        snapshot: blockedSnapshot,
        auditLog: [],
        now,
        teacherId: "teacher_blocked_invite",
        createAuditLogEntry: auditEntry
      });
      throw new Error("Expected invitation session creation to be blocked.");
    } catch (error) {
      expect(error).toBeInstanceOf(LocalInvitationSessionBlockedError);
      const blockedError = error as LocalInvitationSessionBlockedError;

      expect(blockedError.message).toBe("Staff SSO is enforced but the identity provider is not connected.");
      expect(blockedError.snapshot.adminNotifications[0]).toMatchObject({
        category: "security",
        severity: "critical",
        title: "Session blocked for Nora Patel",
        message: "Staff SSO is enforced but the identity provider is not connected.",
        entityType: "session",
        entityId: "teacher_blocked_invite",
        createdAt: now
      });
      expect(blockedError.auditLog[0]).toMatchObject({
        action: "session.blocked",
        entityType: "session",
        entityId: "teacher_blocked_invite",
        metadata: {
          source: "invitation",
          reason: "Staff SSO is enforced but the identity provider is not connected.",
          roles: "teacher,reviewer"
        }
      });
    }
  });
});
