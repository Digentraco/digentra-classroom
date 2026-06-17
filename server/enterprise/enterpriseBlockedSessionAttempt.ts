import type {
  AdminNotification,
  EnterpriseRole
} from "../../src/features/enterprise/types";

export interface BlockedSessionSubject {
  id: string;
  name: string;
  email?: string;
  roles: EnterpriseRole[];
  organizationUnitId?: string;
}

export interface BlockedSessionNotificationInput {
  tenantId: string;
  subject: BlockedSessionSubject;
  reason: string;
  now: string;
  idSuffix: string;
}

export function buildBlockedSessionNotification(
  input: BlockedSessionNotificationInput
): AdminNotification {
  return {
    id: `notification_session_blocked_${input.idSuffix}`,
    tenantId: input.tenantId,
    category: "security",
    severity: "critical",
    status: "unread",
    title: `Session blocked for ${input.subject.name}`,
    message: input.reason,
    entityType: "session",
    entityId: input.subject.id,
    createdAt: input.now
  };
}

export function blockedSessionAuditMetadata(input: {
  source: "invitation" | "demo" | "sso";
  reason: string;
  roles: EnterpriseRole[];
}) {
  return {
    source: input.source,
    reason: input.reason,
    roles: input.roles.join(",")
  };
}
