import type {
  AuditLogEntry,
  CreateEnterpriseInvitationInput,
  EnterpriseInvitation,
  EnterpriseSnapshot
} from "./types";

export interface RunLocalInvitationCreationInput {
  input: CreateEnterpriseInvitationInput;
  snapshot: EnterpriseSnapshot;
  auditLog: AuditLogEntry[];
  now?: string;
  invitationId?: string;
  tokenPreview?: string;
  createAuditLogEntry: (
    action: AuditLogEntry["action"],
    entityType: AuditLogEntry["entityType"],
    entityId?: string,
    metadata?: AuditLogEntry["metadata"]
  ) => AuditLogEntry;
}

export interface RunLocalInvitationCreationResult {
  snapshot: EnterpriseSnapshot;
  auditLog: AuditLogEntry[];
  invitation: EnterpriseInvitation;
}

function localInvitationTokenPreview(): string {
  return Math.random().toString(36).slice(2, 10).toUpperCase();
}

export function runLocalInvitationCreation({
  input,
  snapshot,
  auditLog,
  now = new Date().toISOString(),
  invitationId = `local_invite_${Date.now()}`,
  tokenPreview = localInvitationTokenPreview(),
  createAuditLogEntry
}: RunLocalInvitationCreationInput): RunLocalInvitationCreationResult {
  const email = input.email.trim().toLowerCase();
  const invitation: EnterpriseInvitation = {
    id: invitationId,
    tenantId: snapshot.tenant.id,
    email,
    name: input.name?.trim() || undefined,
    roles: input.roles,
    organizationUnitId: input.organizationUnitId,
    status: "pending",
    tokenPreview,
    invitedById: snapshot.user.id,
    invitedByName: snapshot.user.name,
    createdAt: now,
    expiresAt: new Date(new Date(now).getTime() + input.expiresInDays * 24 * 60 * 60 * 1000).toISOString()
  };

  return {
    snapshot: {
      ...snapshot,
      invitations: [invitation, ...snapshot.invitations]
    },
    auditLog: [
      createAuditLogEntry("invitation.created", "invitation", invitation.id, {
        email,
        roles: input.roles.join(",")
      }),
      ...auditLog
    ],
    invitation
  };
}
