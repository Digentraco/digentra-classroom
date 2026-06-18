import { describe, expect, it } from "vitest";
import {
  buildLocalAccessReviewFindings,
  privilegedRolesForSnapshot
} from "./enterpriseLocalAccessReviewFindings";
import { enterpriseSnapshot } from "./mockEnterpriseData";
import type { EnterpriseSnapshot } from "./types";

describe("enterprise local access review findings", () => {
  it("identifies privileged roles and builds access review findings from a snapshot", () => {
    const privilegedRoles = privilegedRolesForSnapshot(enterpriseSnapshot);
    const findings = buildLocalAccessReviewFindings(enterpriseSnapshot);

    expect(privilegedRoles.has("owner")).toBe(true);
    expect(privilegedRoles.has("teacher")).toBe(false);
    expect(findings.length).toBeGreaterThan(0);
    expect(findings).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          issue: "Active session has passed its expiration time.",
          status: "open",
          recommendedAction: expect.stringContaining("Revoke or expire")
        })
      ])
    );
  });

  it("separates untrusted device and re-auth policy findings for active sessions", () => {
    const snapshot = structuredClone(enterpriseSnapshot) as EnterpriseSnapshot;
    snapshot.sessions = [
      {
        id: "session_policy_unit",
        tenantId: enterpriseSnapshot.tenant.id,
        userId: "teacher_policy",
        userName: "Policy Teacher",
        userEmail: "policy@northview.edu",
        roles: ["teacher"],
        deviceName: "Personal Chrome",
        deviceTrustLevel: "untrusted",
        ipAddress: "127.0.0.1",
        status: "active",
        createdAt: "2026-06-18T08:00:00.000Z",
        lastSeenAt: "2026-06-18T09:00:00.000Z",
        reauthRequiredAt: "2026-06-18T09:30:00.000Z",
        expiresAt: "2026-06-19T08:00:00.000Z"
      }
    ];
    snapshot.teachers = [];
    snapshot.students = [];
    snapshot.invitations = [];
    snapshot.rolePermissions = [];

    expect(buildLocalAccessReviewFindings(snapshot, new Date("2026-06-18T10:00:00.000Z").getTime())).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          issue: "Active session is due for enterprise re-authentication.",
          severity: "warning"
        }),
        expect.objectContaining({
          issue: "Active session is on an untrusted device.",
          severity: "critical"
        })
      ])
    );
  });
});
