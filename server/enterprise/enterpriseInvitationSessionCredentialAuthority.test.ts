import type { PoolClient } from "pg";
import { describe, expect, it, vi } from "vitest";
import { enterpriseSnapshot } from "../../src/features/enterprise/mockEnterpriseData";
import type { EnterpriseSession, EnterpriseSnapshot } from "../../src/features/enterprise/types";
import { legacyIdToUuid } from "../db/legacyIds";
import { enterpriseSessionTokenHash } from "./enterpriseSessionTokens";
import {
  enterpriseInvitationRecoveredSessionAuthoritySql,
  validateEnterpriseInvitationRecoveredSessionCredential
} from "./enterpriseInvitationSessionCredentialAuthority";

const tenantExternalKey = "tenant_northview";
const tenantUuid = legacyIdToUuid("enterprise_tenant", tenantExternalKey);
const invitationId = "invite_curriculum_coach";
const sessionId = "session_invitation_accept_001";
const sessionToken = `dst1.${"a".repeat(32)}.${"b".repeat(43)}`;

function acceptedSnapshot(): EnterpriseSnapshot {
  const snapshot = structuredClone(enterpriseSnapshot);
  const invitation = snapshot.invitations.find((value) => value.id === invitationId)!;
  const session: EnterpriseSession = {
    createdAt: "2026-07-14T10:00:00.000Z",
    deviceName: "Managed Mac",
    expiresAt: "2026-07-15T10:00:00.000Z",
    id: sessionId,
    ipAddress: "203.0.113.10",
    lastSeenAt: "2026-07-14T10:00:00.000Z",
    roles: invitation.roles,
    status: "active",
    tenantId: tenantExternalKey,
    userId: "teacher_invitation_accept_001",
    userName: invitation.name ?? "Invited teacher"
  };

  Object.assign(invitation, {
    acceptedAt: "2026-07-14T10:00:00.000Z",
    acceptedByUserId: session.userId,
    status: "accepted"
  });
  snapshot.sessions.push(session);
  return snapshot;
}

function clientWithRows(rows: Record<string, unknown>[]) {
  const query = vi.fn(async (text: string) => ({
    rows: text === enterpriseInvitationRecoveredSessionAuthoritySql ? rows : []
  }));
  return { query } as unknown as PoolClient & { query: typeof query };
}

describe("enterprise invitation recovered session credential authority", () => {
  it("uses the database clock and locks the live session, user, and invitation authority", async () => {
    const snapshot = acceptedSnapshot();
    const client = clientWithRows([{
      invitation_external_key: invitationId,
      session_external_key: sessionId,
      user_external_key: "teacher_invitation_accept_001"
    }]);

    const auth = await validateEnterpriseInvitationRecoveredSessionCredential({
      baseSnapshot: snapshot,
      client,
      invitationId,
      sessionId,
      sessionToken,
      tenantExternalKey
    });

    expect(auth).toEqual({
      session: snapshot.sessions.find((value) => value.id === sessionId),
      sessionToken,
      snapshot
    });
    expect(enterpriseInvitationRecoveredSessionAuthoritySql).toContain(
      "sessions.expires_at > statement_timestamp()"
    );
    expect(enterpriseInvitationRecoveredSessionAuthoritySql).toContain(
      "FOR UPDATE OF sessions, users, invitations"
    );
    expect(client.query).toHaveBeenNthCalledWith(
      1,
      "SELECT set_config('app.tenant_id', $1, true)",
      [tenantUuid]
    );
    expect(client.query).toHaveBeenNthCalledWith(
      2,
      enterpriseInvitationRecoveredSessionAuthoritySql,
      [
        tenantUuid,
        sessionId,
        invitationId,
        enterpriseSessionTokenHash(sessionToken)
      ]
    );
  });

  it("rejects absent or ambiguous database authority", async () => {
    for (const rows of [
      [],
      [
        {
          invitation_external_key: invitationId,
          session_external_key: sessionId,
          user_external_key: "teacher_invitation_accept_001"
        },
        {
          invitation_external_key: invitationId,
          session_external_key: sessionId,
          user_external_key: "teacher_invitation_accept_001"
        }
      ]
    ]) {
      await expect(validateEnterpriseInvitationRecoveredSessionCredential({
        baseSnapshot: acceptedSnapshot(),
        client: clientWithRows(rows),
        invitationId,
        sessionId,
        sessionToken,
        tenantExternalKey
      })).rejects.toThrow("Invitation acceptance replay database authority is unavailable.");
    }
  });

  it("rejects stale snapshot authority even when a row is returned", async () => {
    const snapshot = acceptedSnapshot();
    snapshot.sessions.find((value) => value.id === sessionId)!.status = "revoked";
    const client = clientWithRows([{
      invitation_external_key: invitationId,
      session_external_key: sessionId,
      user_external_key: "teacher_invitation_accept_001"
    }]);

    await expect(validateEnterpriseInvitationRecoveredSessionCredential({
      baseSnapshot: snapshot,
      client,
      invitationId,
      sessionId,
      sessionToken,
      tenantExternalKey
    })).rejects.toThrow("Invitation acceptance replay snapshot authority does not match.");
  });
});
