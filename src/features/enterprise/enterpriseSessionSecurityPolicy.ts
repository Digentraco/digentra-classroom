import type {
  EnterpriseSession,
  SessionPolicyExceptionApproval
} from "./types";

export type EnterpriseSessionRiskLevel = "low" | "medium" | "high" | "critical";

export interface EnterpriseSessionRiskAssessment {
  approvedPolicyExceptionId?: string;
  deviceName: string;
  expiredPolicyExceptionId?: string;
  idpPolicyException: boolean;
  policyExceptionExpired: boolean;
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
  approvedPolicyException: boolean;
  expiredPolicyException: boolean;
  isExpired: boolean;
  requiresReauth: boolean;
  untrustedDevice: boolean;
}) {
  if (input.isExpired) {
    return "Revoke expired session and force a fresh IdP sign-in.";
  }

  if (input.expiredPolicyException) {
    return "Revoke or re-attest this session; the approved device exception has expired.";
  }

  if (input.untrustedDevice && input.requiresReauth) {
    return "Revoke the device session or require managed-device attestation plus IdP re-authentication.";
  }

  if (input.approvedPolicyException && input.requiresReauth) {
    return "Force IdP re-authentication; approved device exception remains audit-evidence only.";
  }

  if (input.approvedPolicyException) {
    return "Approved device trust exception is active; review before the next access attestation.";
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
  nowMs = Date.now(),
  policyExceptionApprovals: SessionPolicyExceptionApproval[] = []
): EnterpriseSessionRiskAssessment {
  const isActive = session.status === "active";
  const isExpired = new Date(session.expiresAt).getTime() <= nowMs;
  const requiresReauth = isActive && !isExpired && enterpriseSessionRequiresReauth(session, nowMs);
  const approvedPolicyExceptions = policyExceptionApprovals.filter(
    (approval) => approval.sessionId === session.id && approval.status === "approved"
  );
  const approvedPolicyException = approvedPolicyExceptions.find((approval) => {
    const exceptionExpiresAt = approval.exceptionExpiresAt
      ? new Date(approval.exceptionExpiresAt).getTime()
      : Number.POSITIVE_INFINITY;

    return exceptionExpiresAt > nowMs;
  });
  const expiredPolicyException = approvedPolicyExceptions.find((approval) => {
    const exceptionExpiresAt = approval.exceptionExpiresAt
      ? new Date(approval.exceptionExpiresAt).getTime()
      : Number.POSITIVE_INFINITY;

    return exceptionExpiresAt <= nowMs;
  });
  const rawUntrustedDevice = isActive && !isExpired && enterpriseSessionNeedsDeviceTrustReview(session);
  const untrustedDevice = rawUntrustedDevice && !approvedPolicyException;
  const reasonCodes = [
    isExpired ? "expired_session" : undefined,
    requiresReauth ? "reauth_due" : undefined,
    untrustedDevice ? "untrusted_device" : undefined,
    rawUntrustedDevice && approvedPolicyException ? "approved_policy_exception" : undefined,
    rawUntrustedDevice && expiredPolicyException ? "expired_policy_exception" : undefined
  ].filter((code): code is string => Boolean(code));
  const riskScore =
    (isExpired ? 95 : 0) +
    (untrustedDevice ? 55 : 0) +
    (rawUntrustedDevice && approvedPolicyException ? 10 : 0) +
    (rawUntrustedDevice && expiredPolicyException ? 15 : 0) +
    (requiresReauth ? 35 : 0) +
    (isActive && session.roles.some((role) => role !== "student") ? 10 : 0);

  return {
    approvedPolicyExceptionId: approvedPolicyException?.id,
    deviceName: session.deviceName,
    expiredPolicyExceptionId: expiredPolicyException?.id,
    idpPolicyException: untrustedDevice,
    policyExceptionExpired: Boolean(expiredPolicyException),
    reasonCodes,
    recommendedAction: recommendedAction({
      approvedPolicyException: Boolean(approvedPolicyException),
      expiredPolicyException: Boolean(expiredPolicyException),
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
  nowMs = Date.now(),
  policyExceptionApprovals: SessionPolicyExceptionApproval[] = []
) {
  return sessions
    .map((session) =>
      buildEnterpriseSessionRiskAssessment(session, nowMs, policyExceptionApprovals)
    )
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
  nowMs = Date.now(),
  policyExceptionApprovals: SessionPolicyExceptionApproval[] = []
) {
  const activeSessions = sessions.filter((session) => session.status === "active");
  const untrustedDevices = activeSessions.filter(enterpriseSessionNeedsDeviceTrustReview);
  const reauthDue = activeSessions.filter((session) =>
    new Date(session.expiresAt).getTime() > nowMs &&
    enterpriseSessionRequiresReauth(session, nowMs)
  );
  const revocationQueue = buildEnterpriseDeviceRevocationQueue(
    sessions,
    nowMs,
    policyExceptionApprovals
  );

  return {
    active: activeSessions.length,
    deviceTrustAttested: activeSessions.filter(
      (session) => enterpriseSessionDeviceTrustLevel(session) !== "untrusted"
    ).length,
    idpPolicyExceptions: revocationQueue.filter((item) => item.idpPolicyException).length,
    policyExceptionsApproved: policyExceptionApprovals.filter((approval) => approval.status === "approved").length,
    policyExceptionsExpired: policyExceptionApprovals.filter(
      (approval) =>
        approval.status === "approved" &&
        Boolean(approval.exceptionExpiresAt) &&
        new Date(approval.exceptionExpiresAt as string).getTime() <= nowMs
    ).length,
    policyExceptionsPending: policyExceptionApprovals.filter((approval) => approval.status === "pending").length,
    reauthDue: reauthDue.length,
    revocationQueue: revocationQueue.length,
    untrustedDevices: untrustedDevices.length
  };
}
