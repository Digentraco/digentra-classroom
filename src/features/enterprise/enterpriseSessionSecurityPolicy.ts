import type { EnterpriseSession } from "./types";

export type EnterpriseSessionRiskLevel = "low" | "medium" | "high" | "critical";

export interface EnterpriseSessionRiskAssessment {
  deviceName: string;
  idpPolicyException: boolean;
  reasonCodes: string[];
  recommendedAction: string;
  requiresReauth: boolean;
  requiresRevocation: boolean;
  riskLevel: EnterpriseSessionRiskLevel;
  riskScore: number;
  sessionId: string;
  userId: string;
  userName: string;
}

export function enterpriseDeviceTrustLevelFromDeviceName(deviceName: string) {
  return /\b(managed|mdm|jamf|intune|workspace one)\b/i.test(deviceName)
    ? "managed"
    : "untrusted";
}

export function enterpriseSessionDeviceTrustLevel(session: EnterpriseSession) {
  return session.deviceTrustLevel ?? "untrusted";
}

export function enterpriseSessionRequiresReauth(
  session: EnterpriseSession,
  nowMs = Date.now()
) {
  const deadline = session.reauthRequiredAt ?? session.expiresAt;
  return new Date(deadline).getTime() <= nowMs;
}

export function enterpriseSessionNeedsDeviceTrustReview(session: EnterpriseSession) {
  return (
    session.status === "active" &&
    enterpriseSessionDeviceTrustLevel(session) === "untrusted"
  );
}

function riskLevelFromScore(score: number): EnterpriseSessionRiskLevel {
  if (score >= 90) {
    return "critical";
  }

  if (score >= 70) {
    return "high";
  }

  if (score >= 40) {
    return "medium";
  }

  return "low";
}

function recommendedAction(input: {
  isExpired: boolean;
  requiresReauth: boolean;
  untrustedDevice: boolean;
}) {
  if (input.isExpired) {
    return "Revoke expired session and force a fresh IdP sign-in.";
  }

  if (input.untrustedDevice && input.requiresReauth) {
    return "Revoke the device session or require managed-device attestation plus IdP re-authentication.";
  }

  if (input.untrustedDevice) {
    return "Review device trust exception and revoke unless a managed-device exception is approved.";
  }

  if (input.requiresReauth) {
    return "Force IdP re-authentication before keeping this session active.";
  }

  return "No session security action required.";
}

export function buildEnterpriseSessionRiskAssessment(
  session: EnterpriseSession,
  nowMs = Date.now()
): EnterpriseSessionRiskAssessment {
  const isActive = session.status === "active";
  const isExpired = new Date(session.expiresAt).getTime() <= nowMs;
  const requiresReauth = isActive && !isExpired && enterpriseSessionRequiresReauth(session, nowMs);
  const untrustedDevice = isActive && !isExpired && enterpriseSessionNeedsDeviceTrustReview(session);
  const reasonCodes = [
    isExpired ? "expired_session" : undefined,
    requiresReauth ? "reauth_due" : undefined,
    untrustedDevice ? "untrusted_device" : undefined
  ].filter((code): code is string => Boolean(code));
  const riskScore =
    (isExpired ? 95 : 0) +
    (untrustedDevice ? 55 : 0) +
    (requiresReauth ? 35 : 0) +
    (isActive && session.roles.some((role) => role !== "student") ? 10 : 0);

  return {
    deviceName: session.deviceName,
    idpPolicyException: untrustedDevice,
    reasonCodes,
    recommendedAction: recommendedAction({
      isExpired,
      requiresReauth,
      untrustedDevice
    }),
    requiresReauth,
    requiresRevocation: isExpired || (untrustedDevice && requiresReauth),
    riskLevel: riskLevelFromScore(riskScore),
    riskScore,
    sessionId: session.id,
    userId: session.userId,
    userName: session.userName
  };
}

export function buildEnterpriseDeviceRevocationQueue(
  sessions: EnterpriseSession[],
  nowMs = Date.now()
) {
  return sessions
    .map((session) => buildEnterpriseSessionRiskAssessment(session, nowMs))
    .filter((assessment) => assessment.riskLevel !== "low")
    .sort((left, right) => {
      if (right.riskScore !== left.riskScore) {
        return right.riskScore - left.riskScore;
      }

      return left.userName.localeCompare(right.userName);
    });
}

export function enterpriseSessionSecuritySummary(
  sessions: EnterpriseSession[],
  nowMs = Date.now()
) {
  const activeSessions = sessions.filter((session) => session.status === "active");
  const untrustedDevices = activeSessions.filter(enterpriseSessionNeedsDeviceTrustReview);
  const reauthDue = activeSessions.filter((session) =>
    new Date(session.expiresAt).getTime() > nowMs &&
    enterpriseSessionRequiresReauth(session, nowMs)
  );
  const revocationQueue = buildEnterpriseDeviceRevocationQueue(sessions, nowMs);

  return {
    active: activeSessions.length,
    deviceTrustAttested: activeSessions.filter(
      (session) => enterpriseSessionDeviceTrustLevel(session) !== "untrusted"
    ).length,
    idpPolicyExceptions: revocationQueue.filter((item) => item.idpPolicyException).length,
    reauthDue: reauthDue.length,
    revocationQueue: revocationQueue.length,
    untrustedDevices: untrustedDevices.length
  };
}
