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
import { EnterpriseRepositoryError } from "./enterpriseErrors";
import {
  validateBlockedSessionReason,
  validateBlockedSessionSource,
  validateEnterpriseSessionDeviceName,
  validateEnterpriseSessionId,
  validateEnterpriseSessionPolicySubject,
  validateEnterpriseSessionRequestContext,
  validateEnterpriseSessionSubject
} from "./enterpriseIdentityAccessValidation";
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
  const sessionContext = validateEnterpriseSessionRequestContext(context);
  const sessionSubject = validateEnterpriseSessionSubject(subject);
  const now = new Date().toISOString();
  const nowMs = Date.now();
  const normalizedDeviceName = validateEnterpriseSessionDeviceName(deviceName);

  return {
    id: `session_${Date.now()}_${randomUUID().slice(0, 8)}`,
    tenantId: sessionContext.tenantId,
    userId: sessionSubject.id,
    userName: sessionSubject.name,
    userEmail: sessionSubject.email,
    roles: sessionSubject.roles,
    deviceName: normalizedDeviceName,
    deviceTrustLevel: enterpriseDeviceTrustLevelFromDeviceName(normalizedDeviceName),
    ipAddress: sessionContext.ipAddress || "0.0.0.0",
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
  const sessionContext = validateEnterpriseSessionRequestContext(context);
  const sessionSubject = validateEnterpriseSessionSubject(subject);
  const validatedSessionId = sessionId ? validateEnterpriseSessionId(sessionId) : undefined;

  return {
    id: sessionSubject.id,
    tenantId: sessionContext.tenantId,
    name: sessionSubject.name,
    email: sessionSubject.email,
    roles: sessionSubject.roles,
    organizationUnitId: sessionSubject.organizationUnitId,
    sessionId: validatedSessionId,
    requestId: sessionContext.requestId,
    ipAddress: sessionContext.ipAddress,
    userAgent: sessionContext.userAgent
  };
}

function isStaffSessionSubject(subject: Pick<EnterpriseSessionSubject, "roles">): boolean {
  return subject.roles.some((role) => role !== "student");
}

export function sessionPolicyBlockReason(
  snapshot: EnterpriseSnapshot,
  subject: Pick<EnterpriseSessionSubject, "email" | "roles">
): string | undefined {
  const policySubject = validateEnterpriseSessionPolicySubject(subject);
  const isStaff = isStaffSessionSubject(policySubject);
  const isOwnerRecovery = policySubject.roles.includes("owner");

  if (isStaff) {
    const emailDomain = policySubject.email?.split("@")[1]?.toLowerCase();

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
  const context = validateEnterpriseSessionRequestContext(input.context);
  const subject = validateEnterpriseSessionSubject(input.subject);
  const reason = validateBlockedSessionReason(input.reason);
  const source = validateBlockedSessionSource(input.source);
  assertSessionPolicyTenantAuthority({
    actualTenantId: input.snapshot.tenant.id,
    expectedTenantId: context.tenantId,
    message: "Cross-tenant blocked session attempt snapshot rejected."
  });
  const actor = actorFromSessionSubject(context, subject);
  const now = new Date().toISOString();
  const notification = buildBlockedSessionNotification({
    tenantId: context.tenantId,
    subject,
    reason,
    now,
    idSuffix: `${Date.now()}_${randomUUID().slice(0, 8)}`
  });

  await input.dependencies.updateState((stateToUpdate) => {
    assertSessionPolicyTenantAuthority({
      actualTenantId: stateToUpdate.snapshot.tenant.id,
      expectedTenantId: context.tenantId,
      message: "Cross-tenant blocked session attempt state rejected."
    });

    return {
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
          subject.id,
          blockedSessionAuditMetadata({
            source,
            reason,
            roles: subject.roles
          })
        ),
        ...stateToUpdate.auditLog
      ]
    };
  });
}

function assertSessionPolicyTenantAuthority(input: {
  actualTenantId?: string;
  expectedTenantId: string;
  message: string;
}): void {
  if (input.actualTenantId !== input.expectedTenantId) {
    throw new EnterpriseRepositoryError(403, input.message);
  }
}
