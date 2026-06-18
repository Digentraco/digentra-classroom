import { describe, expect, it } from "vitest";
import {
  buildEnterpriseDeviceRevocationQueue,
  buildEnterpriseSessionRiskAssessment,
  enterpriseDeviceTrustLevelFromDeviceName,
  enterpriseSessionSecuritySummary
} from "./enterpriseSessionSecurityPolicy";
import type { EnterpriseSession } from "./types";

const now = new Date("2026-06-18T12:00:00.000Z").getTime();

function session(overrides: Partial<EnterpriseSession> = {}): EnterpriseSession {
  return {
    createdAt: "2026-06-18T08:00:00.000Z",
    deviceName: "Managed Mac",
    deviceTrustLevel: "managed",
    expiresAt: "2026-06-19T08:00:00.000Z",
    id: "session_unit",
    ipAddress: "127.0.0.1",
    lastSeenAt: "2026-06-18T09:00:00.000Z",
    reauthRequiredAt: "2026-06-18T20:00:00.000Z",
    roles: ["teacher"],
    status: "active",
    tenantId: "tenant_unit",
    userEmail: "teacher@example.edu",
    userId: "teacher_unit",
    userName: "Teacher Unit",
    ...overrides
  };
}

describe("enterprise session security policy", () => {
  it("derives managed device trust from MDM-style device names", () => {
    expect(enterpriseDeviceTrustLevelFromDeviceName("Jamf Managed MacBook")).toBe("managed");
    expect(enterpriseDeviceTrustLevelFromDeviceName("Personal Chrome")).toBe("untrusted");
  });

  it("scores untrusted re-auth due staff sessions into the revocation queue", () => {
    const assessment = buildEnterpriseSessionRiskAssessment(
      session({
        deviceName: "Personal Chrome",
        deviceTrustLevel: "untrusted",
        reauthRequiredAt: "2026-06-18T10:00:00.000Z"
      }),
      now
    );

    expect(assessment).toMatchObject({
      idpPolicyException: true,
      reasonCodes: ["reauth_due", "untrusted_device"],
      requiresReauth: true,
      requiresRevocation: true,
      riskLevel: "critical",
      riskScore: 100
    });
    expect(assessment.recommendedAction).toContain("managed-device attestation");
  });

  it("prioritizes expired sessions ahead of device trust exceptions", () => {
    const expired = session({
      expiresAt: "2026-06-18T09:00:00.000Z",
      id: "session_expired",
      reauthRequiredAt: "2026-06-18T08:00:00.000Z",
      userName: "Expired User"
    });
    const untrusted = session({
      deviceName: "Personal Chrome",
      deviceTrustLevel: "untrusted",
      id: "session_untrusted",
      userName: "Untrusted User"
    });

    const queue = buildEnterpriseDeviceRevocationQueue([untrusted, expired], now);

    expect(queue.map((item) => item.sessionId)).toEqual([
      "session_expired",
      "session_untrusted"
    ]);
    expect(queue[0]).toMatchObject({
      reasonCodes: ["expired_session"],
      recommendedAction: "Revoke expired session and force a fresh IdP sign-in."
    });
  });

  it("summarizes IdP policy exceptions and queued revocation work", () => {
    const summary = enterpriseSessionSecuritySummary(
      [
        session(),
        session({
          deviceName: "Personal Chrome",
          deviceTrustLevel: "untrusted",
          id: "session_untrusted",
          reauthRequiredAt: "2026-06-18T10:00:00.000Z"
        })
      ],
      now
    );

    expect(summary).toEqual({
      active: 2,
      deviceTrustAttested: 1,
      idpPolicyExceptions: 1,
      policyExceptionsApproved: 0,
      policyExceptionsExpired: 0,
      policyExceptionsPending: 0,
      reauthDue: 1,
      revocationQueue: 1,
      untrustedDevices: 1
    });
  });

  it("keeps approved policy exceptions auditable without waiving re-authentication", () => {
    const riskySession = session({
      deviceName: "Personal Chrome",
      deviceTrustLevel: "untrusted",
      id: "session_approved_exception",
      reauthRequiredAt: "2026-06-18T10:00:00.000Z"
    });
    const assessment = buildEnterpriseSessionRiskAssessment(riskySession, now, [
      {
        id: "session_exception_approved",
        tenantId: "tenant_unit",
        sessionId: riskySession.id,
        userId: riskySession.userId,
        userName: riskySession.userName,
        deviceName: riskySession.deviceName,
        ipAddress: riskySession.ipAddress,
        riskLevel: "critical",
        riskScore: 100,
        reasonCodes: ["reauth_due", "untrusted_device"],
        recommendedAction: "Review.",
        exceptionTtlHours: 8,
        mobileRecoveryRequired: true,
        privilegedSession: true,
        status: "approved",
        requestedById: "owner_unit",
        requestedByName: "Owner Unit",
        createdAt: "2026-06-18T09:00:00.000Z",
        reviewDueAt: "2026-06-18T13:00:00.000Z",
        reviewedAt: "2026-06-18T09:30:00.000Z",
        reviewedById: "owner_unit",
        reviewedByName: "Owner Unit"
      }
    ]);

    expect(assessment).toMatchObject({
      approvedPolicyExceptionId: "session_exception_approved",
      idpPolicyException: false,
      reasonCodes: ["reauth_due", "approved_policy_exception"],
      requiresReauth: true,
      requiresRevocation: false,
      riskLevel: "medium"
    });
  });
});
