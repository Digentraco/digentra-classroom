import { randomUUID } from "crypto";
import type {
  AuditAction,
  AuditLogEntry,
  EnterpriseRole,
  EnterpriseSession,
  EnterpriseSnapshot
} from "../../src/features/enterprise/types";
import {
  blockedSessionAuditMetadata,
  buildBlockedSessionNotification
} from "./enterpriseBlockedSessionAttempt";
import { enterpriseDeviceTrustLevelFromDeviceName } from "../../src/features/enterprise/enterpriseSessionSecurityPolicy";
import type { EnterpriseStateFile } from "./enterpriseStateTypes";

export interface EnterpriseSessionRequestContext {
  tenantId: string;
  requestId?: string;
  ipAddress?: string;
  userAgent?: string;
}

export interface EnterpriseSessionSubject {
  id: string;
  name: string;
  email?: string;
  roles: EnterpriseRole[];
  organizationUnitId?: string;
}

export interface EnterpriseSessionActor extends EnterpriseSessionSubject {
  tenantId: string;
  sessionId?: string;
  requestId?: string;
  ipAddress?: string;
  userAgent?: string;
}

export interface BlockedSessionAttemptInput {
  snapshot: EnterpriseSnapshot;
  context: EnterpriseSessionRequestContext;
  subject: EnterpriseSessionSubject;
  reason: string;
  source: "invitation" | "demo" | "sso";
}

export interface BlockedSessionAttemptDependencies {
  createAuditLogEntry: (
    actor: EnterpriseSessionActor,
    action: AuditAction,
    entityType: AuditLogEntry["entityType"],
    entityId?: string,
    metadata?: AuditLogEntry["metadata"]
  ) => AuditLogEntry;
  updateState: (
    mutator: (state: EnterpriseStateFile) => EnterpriseStateFile
  ) => Promise<EnterpriseStateFile>;
}

export function createSessionRecord(
  context: EnterpriseSessionRequestContext,
  subject: Pick<EnterpriseSessionSubject, "email" | "id" | "name" | "roles">,
  deviceName: string
): EnterpriseSession {
  const now = new Date().toISOString();
  const nowMs = Date.now();
  const normalizedDeviceName = deviceName.trim() || "Unknown device";

  return {
    id: `session_${Date.now()}_${randomUUID().slice(0, 8)}`,
    tenantId: context.tenantId,
    userId: subject.id,
    userName: subject.name,
    userEmail: subject.email,
    roles: subject.roles,
    deviceName: normalizedDeviceName,
    deviceTrustLevel: enterpriseDeviceTrustLevelFromDeviceName(normalizedDeviceName),
    ipAddress: context.ipAddress || "0.0.0.0",
    status: "active",
    createdAt: now,
    lastSeenAt: now,
    reauthRequiredAt: new Date(nowMs + 12 * 60 * 60 * 1000).toISOString(),
    expiresAt: new Date(nowMs + 24 * 60 * 60 * 1000).toISOString()
  };
}

export function actorFromSessionSubject(
  context: EnterpriseSessionRequestContext,
  subject: EnterpriseSessionSubject,
  sessionId?: string
): EnterpriseSessionActor {
  return {
    id: subject.id,
    tenantId: context.tenantId,
    name: subject.name,
    email: subject.email,
    roles: subject.roles,
    organizationUnitId: subject.organizationUnitId,
    sessionId,
    requestId: context.requestId,
    ipAddress: context.ipAddress,
    userAgent: context.userAgent
  };
}

function isStaffSessionSubject(subject: Pick<EnterpriseSessionSubject, "roles">): boolean {
  return subject.roles.some((role) => role !== "student");
}

export function sessionPolicyBlockReason(
  snapshot: EnterpriseSnapshot,
  subject: Pick<EnterpriseSessionSubject, "email" | "roles">
): string | undefined {
  const isStaff = isStaffSessionSubject(subject);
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

export async function recordBlockedSessionAttempt(
  input: BlockedSessionAttemptInput & {
    dependencies: BlockedSessionAttemptDependencies;
  }
): Promise<void> {
  const actor = actorFromSessionSubject(input.context, input.subject);
  const now = new Date().toISOString();
  const notification = buildBlockedSessionNotification({
    tenantId: input.context.tenantId,
    subject: input.subject,
    reason: input.reason,
    now,
    idSuffix: `${Date.now()}_${randomUUID().slice(0, 8)}`
  });

  await input.dependencies.updateState((stateToUpdate) => ({
    ...stateToUpdate,
    snapshot: {
      ...stateToUpdate.snapshot,
      adminNotifications: [notification, ...stateToUpdate.snapshot.adminNotifications]
    },
    auditLog: [
      input.dependencies.createAuditLogEntry(
        actor,
        "session.blocked",
        "session",
        input.subject.id,
        blockedSessionAuditMetadata({
          source: input.source,
          reason: input.reason,
          roles: input.subject.roles
        })
      ),
      ...stateToUpdate.auditLog
    ]
  }));
}
