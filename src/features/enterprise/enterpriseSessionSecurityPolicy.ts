import type { EnterpriseSession } from "./types";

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

export function enterpriseSessionSecuritySummary(
  sessions: EnterpriseSession[],
  nowMs = Date.now()
) {
  const activeSessions = sessions.filter((session) => session.status === "active");
  const untrustedDevices = activeSessions.filter(enterpriseSessionNeedsDeviceTrustReview);
  const reauthDue = activeSessions.filter((session) =>
    enterpriseSessionRequiresReauth(session, nowMs)
  );

  return {
    active: activeSessions.length,
    deviceTrustAttested: activeSessions.filter(
      (session) => enterpriseSessionDeviceTrustLevel(session) !== "untrusted"
    ).length,
    reauthDue: reauthDue.length,
    untrustedDevices: untrustedDevices.length
  };
}
