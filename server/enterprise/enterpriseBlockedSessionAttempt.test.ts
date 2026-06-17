import { describe, expect, it } from "vitest";
import {
  blockedSessionAuditMetadata,
  buildBlockedSessionNotification
} from "./enterpriseBlockedSessionAttempt";

describe("enterprise blocked session attempt", () => {
  it("builds a security notification for blocked session attempts", () => {
    const notification = buildBlockedSessionNotification({
      idSuffix: "1234_abcd",
      now: "2026-06-15T12:00:00.000Z",
      reason: "Staff SSO is enforced but the identity provider is not connected.",
      subject: {
        id: "teacher_unit",
        name: "Ada Teacher",
        roles: ["teacher"]
      },
      tenantId: "tenant_unit"
    });

    expect(notification).toEqual({
      category: "security",
      createdAt: "2026-06-15T12:00:00.000Z",
      entityId: "teacher_unit",
      entityType: "session",
      id: "notification_session_blocked_1234_abcd",
      message: "Staff SSO is enforced but the identity provider is not connected.",
      severity: "critical",
      status: "unread",
      tenantId: "tenant_unit",
      title: "Session blocked for Ada Teacher"
    });
  });

  it("builds audit metadata with stable role serialization", () => {
    expect(
      blockedSessionAuditMetadata({
        reason: "Student self-access is disabled for this tenant.",
        roles: ["student"],
        source: "sso"
      })
    ).toEqual({
      reason: "Student self-access is disabled for this tenant.",
      roles: "student",
      source: "sso"
    });
  });
});
