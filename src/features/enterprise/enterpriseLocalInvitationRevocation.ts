import type {
  AuditLogEntry,
  EnterpriseSnapshot
} from "./types";

export interface RunLocalInvitationRevocationInput {
  invitationId: string;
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

export interface RunLocalInvitationRevocationResult {
  snapshot: EnterpriseSnapshot;
  auditLog: AuditLogEntry[];
}

export function runLocalInvitationRevocation({
  invitationId,
  snapshot,
  auditLog,
  now = new Date().toISOString(),
  createAuditLogEntry
}: RunLocalInvitationRevocationInput): RunLocalInvitationRevocationResult {
  return {
    snapshot: {
      ...snapshot,
      invitations: snapshot.invitations.map((invitation) =>
        invitation.id === invitationId
          ? {
              ...invitation,
              status: "revoked",
              revokedAt: now,
              revokedByName: snapshot.user.name
            }
          : invitation
      )
    },
    auditLog: [
      createAuditLogEntry("invitation.revoked", "invitation", invitationId),
      ...auditLog
    ]
  };
}
