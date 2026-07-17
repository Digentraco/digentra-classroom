import type { EnterpriseInvitationCreationResponse } from "./enterpriseInvitationCredentialRecoveryContract";
import type { EnterpriseInvitation } from "./types";

export function enterpriseInvitationAcceptanceCodeForView(input: {
  credential: EnterpriseInvitationCreationResponse["result"] | undefined;
  invitation: EnterpriseInvitation;
}): string | undefined {
  const credentialInvitation = input.credential?.invitation;

  if (
    !input.credential ||
    !credentialInvitation ||
    input.invitation.status !== "pending" ||
    credentialInvitation.status !== "pending" ||
    credentialInvitation.id !== input.invitation.id ||
    credentialInvitation.tenantId !== input.invitation.tenantId ||
    credentialInvitation.email !== input.invitation.email
  ) {
    return undefined;
  }

  return input.credential.acceptanceCode;
}
