import {
  AuditLogEntry,
  EnterpriseSession,
  EnterpriseSnapshot
} from "./types";
import { enterpriseDeviceTrustLevelFromDeviceName } from "./enterpriseSessionSecurityPolicy";

export interface LocalSessionSubject {
  id: string;
  name: string;
  email?: string;
  roles: EnterpriseSession["roles"];
}

export interface CreateLocalSessionInput {
  snapshot: EnterpriseSnapshot;
  subject: LocalSessionSubject;
  deviceName: string;
  now?: string;
  sessionId?: string;
}

export interface RecordLocalBlockedSessionAttemptInput {
  snapshot: EnterpriseSnapshot;
  auditLog: AuditLogEntry[];
  subject: LocalSessionSubject;
  reason: string;
  source: "invitation" | "demo" | "sso";
  now?: string;
  createAuditLogEntry: (
    action: AuditLogEntry["action"],
    entityType: AuditLogEntry["entityType"],
    entityId?: string,
    metadata?: AuditLogEntry["metadata"]
  ) => AuditLogEntry;
}

export interface RecordLocalBlockedSessionAttemptResult {
  snapshot: EnterpriseSnapshot;
  auditLog: AuditLogEntry[];
}

export interface RunLocalSessionRevocationInput {
  sessionId: string;
  snapshot: EnterpriseSnapshot;
  auditLog: AuditLogEntry[];
  now?: string;
  createAuditLogEntry: (
    action: AuditLogEntry["action"],
    entityType: AuditLogEntry["entityType"],
    entityId?: string,
    metadata?: AuditLogEntry["metadata"]
  ) => AuditLogEntry;
}

export interface RunLocalSessionRevocationResult {
  snapshot: EnterpriseSnapshot;
  auditLog: AuditLogEntry[];
}

export function createLocalSession({
  snapshot,
  subject,
  deviceName,
  now = new Date().toISOString(),
  sessionId = `local_session_${Date.now()}`
}: CreateLocalSessionInput): EnterpriseSession {
  const nowMs = new Date(now).getTime();
  const normalizedDeviceName = deviceName.trim() || "Unknown device";

  return {
    id: sessionId,
    tenantId: snapshot.tenant.id,
    userId: subject.id,
    userName: subject.name,
    userEmail: subject.email,
    roles: subject.roles,
    deviceName: normalizedDeviceName,
    deviceTrustLevel: enterpriseDeviceTrustLevelFromDeviceName(normalizedDeviceName),
    ipAddress: "127.0.0.1",
    status: "active",
    createdAt: now,
    lastSeenAt: now,
    reauthRequiredAt: new Date(nowMs + 12 * 60 * 60 * 1000).toISOString(),
    expiresAt: new Date(nowMs + 24 * 60 * 60 * 1000).toISOString()
  };
}

export function isLocalStaffSessionSubject(subject: Pick<LocalSessionSubject, "roles">): boolean {
  return subject.roles.some((role) => role !== "student");
}

export function localSessionPolicyBlockReason(
  snapshot: EnterpriseSnapshot,
  subject: Pick<LocalSessionSubject, "email" | "roles">
): string | undefined {
  const isStaff = isLocalStaffSessionSubject(subject);
  const isOwnerRecovery = subject.roles.includes("owner");

  if (isStaff) {
    const emailDomain = subject.email?.split("@")[1]?.toLowerCase();

    if (
      emailDomain &&
      snapshot.securityPolicy.allowedEmailDomains.length &&
      !snapshot.securityPolicy.allowedEmailDomains.includes(emailDomain)
    ) {
      return "Staff email domain is not allowed for this tenant.";
    }

    if (!isOwnerRecovery && snapshot.sso.enforcedForStaff && snapshot.sso.status !== "connected") {
      return "Staff SSO is enforced but the identity provider is not connected.";
    }
  }

  if (!isStaff && !snapshot.securityPolicy.allowStudentSelfAccess) {
    return "Student self-access is disabled for this tenant.";
  }

  if (!isStaff && snapshot.sso.enforcedForStudents && snapshot.sso.status !== "connected") {
    return "Student SSO is enforced but the identity provider is not connected.";
  }

  return undefined;
}

export function recordLocalBlockedSessionAttempt({
  snapshot,
  auditLog,
  subject,
  reason,
  source,
  now = new Date().toISOString(),
  createAuditLogEntry
}: RecordLocalBlockedSessionAttemptInput): RecordLocalBlockedSessionAttemptResult {
  const notification: EnterpriseSnapshot["adminNotifications"][number] = {
    id: `local_notification_session_blocked_${Date.now()}`,
    tenantId: snapshot.tenant.id,
    category: "security",
    severity: "critical",
    status: "unread",
    title: `Session blocked for ${subject.name}`,
    message: reason,
    entityType: "session",
    entityId: subject.id,
    createdAt: now
  };

  return {
    snapshot: {
      ...snapshot,
      adminNotifications: [notification, ...snapshot.adminNotifications]
    },
    auditLog: [
      createAuditLogEntry("session.blocked", "session", subject.id, {
        source,
        reason,
        roles: subject.roles.join(",")
      }),
      ...auditLog
    ]
  };
}

export function runLocalSessionRevocation({
  sessionId,
  snapshot,
  auditLog,
  now = new Date().toISOString(),
  createAuditLogEntry
}: RunLocalSessionRevocationInput): RunLocalSessionRevocationResult {
  return {
    snapshot: {
      ...snapshot,
      sessions: snapshot.sessions.map((session) =>
        session.id === sessionId
          ? {
              ...session,
              status: "revoked" as const,
              revokedAt: now
            }
          : session
      )
    },
    auditLog: [
      createAuditLogEntry("session.revoked", "session", sessionId),
      ...auditLog
    ]
  };
}
