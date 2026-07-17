import type { PoolClient } from "pg";
import type {
  EnterpriseSessionIssuanceResult,
  EnterpriseSnapshot
} from "../../src/features/enterprise/types";
import { legacyIdToUuid } from "../db/legacyIds";
import { getPostgresPool, withPostgresTransaction } from "../db/pool";
import { EnterpriseRepositoryError } from "./enterpriseErrors";
import { enterpriseSessionTokenHash } from "./enterpriseSessionTokens";

type RecoveredSessionAuthorityRow = {
  invitation_external_key: string;
  session_external_key: string;
  user_external_key: string;
};

export const enterpriseInvitationRecoveredSessionAuthoritySql = `
SELECT sessions.external_key AS session_external_key,
  users.external_key AS user_external_key,
  invitations.external_key AS invitation_external_key
FROM enterprise_sessions sessions
JOIN enterprise_users users
  ON users.id = sessions.user_id
  AND users.tenant_id = sessions.tenant_id
  AND users.status = 'active'
  AND users.deprovisioned_at IS NULL
  AND users.deleted_at IS NULL
JOIN enterprise_invitations invitations
  ON invitations.tenant_id = sessions.tenant_id
  AND invitations.accepted_by_user_id = sessions.user_id
  AND invitations.external_key = $3
  AND invitations.status = 'accepted'
  AND invitations.deleted_at IS NULL
WHERE sessions.tenant_id = $1
  AND sessions.external_key = $2
  AND sessions.token_hash = $4
  AND sessions.status = 'active'
  AND sessions.revoked_at IS NULL
  AND sessions.expires_at > statement_timestamp()
  AND sessions.metadata->>'invitationId' = invitations.external_key
LIMIT 2
FOR UPDATE OF sessions, users, invitations
`;

export async function validateEnterpriseInvitationRecoveredSessionCredential(input: {
  baseSnapshot: EnterpriseSnapshot;
  client?: PoolClient;
  invitationId: string;
  sessionId: string;
  sessionToken: string;
  tenantExternalKey: string;
}): Promise<EnterpriseSessionIssuanceResult> {
  const validate = async (client: PoolClient): Promise<EnterpriseSessionIssuanceResult> => {
    const tenantUuid = legacyIdToUuid("enterprise_tenant", input.tenantExternalKey);
    await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenantUuid]);
    const authority = await client.query<RecoveredSessionAuthorityRow>(
      enterpriseInvitationRecoveredSessionAuthoritySql,
      [
        tenantUuid,
        input.sessionId,
        input.invitationId,
        enterpriseSessionTokenHash(input.sessionToken)
      ]
    );

    if (authority.rows.length !== 1) {
      throw new EnterpriseRepositoryError(
        409,
        "Invitation acceptance replay database authority is unavailable."
      );
    }

    const row = authority.rows[0]!;
    const session = input.baseSnapshot.sessions.find(
      (value) => value.id === input.sessionId
    );
    const invitation = input.baseSnapshot.invitations.find(
      (value) => value.id === input.invitationId
    );

    if (
      input.baseSnapshot.tenant.id !== input.tenantExternalKey ||
      row.session_external_key !== input.sessionId ||
      row.invitation_external_key !== input.invitationId ||
      !session ||
      session.tenantId !== input.tenantExternalKey ||
      session.status !== "active" ||
      session.userId !== row.user_external_key ||
      !invitation ||
      invitation.tenantId !== input.tenantExternalKey ||
      invitation.status !== "accepted" ||
      invitation.acceptedByUserId !== session.userId
    ) {
      throw new EnterpriseRepositoryError(
        409,
        "Invitation acceptance replay snapshot authority does not match."
      );
    }

    return {
      session,
      sessionToken: input.sessionToken,
      snapshot: input.baseSnapshot
    };
  };

  if (input.client) {
    return validate(input.client);
  }

  return withPostgresTransaction(validate, getPostgresPool());
}
