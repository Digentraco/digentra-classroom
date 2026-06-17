import type { EnterpriseInvitation } from "../../src/features/enterprise/types";
import { normalizeStaffRoles } from "./enterpriseStaffRoleNormalization";

const DEFAULT_INVITATION_TTL_MS = 7 * 86400000;

export interface NormalizeEnterpriseInvitationsInput {
  invitations?: EnterpriseInvitation[];
  fallbackInvitations: EnterpriseInvitation[];
  now?: Date;
  tenantId: string;
}

export function normalizeEnterpriseInvitations(
  input: NormalizeEnterpriseInvitationsInput
): EnterpriseInvitation[] {
  const now = input.now ?? new Date();

  return (input.invitations ?? input.fallbackInvitations).map((invitation) => {
    const isExpired =
      invitation.status === "pending" &&
      new Date(invitation.expiresAt).getTime() <= now.getTime();

    return {
      ...invitation,
      tenantId: invitation.tenantId ?? input.tenantId,
      email: invitation.email.trim().toLowerCase(),
      roles: normalizeStaffRoles(invitation.roles, false),
      status: isExpired ? "expired" : invitation.status,
      tokenPreview: invitation.tokenPreview,
      createdAt: invitation.createdAt || now.toISOString(),
      expiresAt:
        invitation.expiresAt ||
        new Date(now.getTime() + DEFAULT_INVITATION_TTL_MS).toISOString()
    };
  });
}
