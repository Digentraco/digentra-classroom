import type { PoolClient } from "pg";
import { describe, expect, it, vi } from "vitest";
import type { EnterpriseActor } from "./enterpriseActor";
import {
  enterpriseInvitationCreateActorForUpdateSql,
  enterpriseInvitationCreatePermissionForUpdateSql,
  enterpriseInvitationCreateRolesForUpdateSql,
  enterpriseInvitationCreateSessionForUpdateSql,
  verifyEnterpriseInvitationCreateAuthorizationInTransaction
} from "./enterpriseInvitationCreateAuthorization";

const actor: EnterpriseActor = {
  id: "user_001",
  name: "Northview Admin",
  roles: ["owner"],
  sessionId: "session_owner_web",
  sessionTokenHash: `sha256:${"a".repeat(64)}`,
  tenantId: "tenant_northview"
};
const tenantId = "11111111-1111-1111-1111-111111111111";
const userId = "22222222-2222-2222-8222-222222222222";

function clientWith(overrides: {
  actorRows?: Record<string, unknown>[];
  permissionRows?: Record<string, unknown>[];
  roleRows?: Record<string, unknown>[];
  sessionRows?: Record<string, unknown>[];
} = {}) {
  const query = vi.fn(async (text: string) => {
    if (text === enterpriseInvitationCreateActorForUpdateSql) {
      return { rows: overrides.actorRows ?? [{ id: userId }] };
    }
    if (text === enterpriseInvitationCreateSessionForUpdateSql) {
      return { rows: overrides.sessionRows ?? [{ id: "session_uuid" }] };
    }
    if (text === enterpriseInvitationCreateRolesForUpdateSql) {
      return { rows: overrides.roleRows ?? [{ role: "owner" }] };
    }
    if (text === enterpriseInvitationCreatePermissionForUpdateSql) {
      return {
        rows: overrides.permissionRows ?? [{
          external_key: "owner",
          payload: { permissions: ["security.manage", "enterprise.read"] }
        }]
      };
    }
    throw new Error(`unexpected query: ${text}`);
  });

  return { query } as unknown as PoolClient & { query: typeof query };
}

describe("enterprise invitation create transaction authorization", () => {
  it("locks and revalidates current actor, session, roles, and permission with the DB clock", async () => {
    const client = clientWith();

    await expect(verifyEnterpriseInvitationCreateAuthorizationInTransaction({
      actor,
      client,
      tenantId
    })).resolves.toBeUndefined();

    expect(client.query.mock.calls.map(([text]) => text)).toEqual([
      enterpriseInvitationCreateActorForUpdateSql,
      enterpriseInvitationCreateSessionForUpdateSql,
      enterpriseInvitationCreateRolesForUpdateSql,
      enterpriseInvitationCreatePermissionForUpdateSql
    ]);
    expect(enterpriseInvitationCreateActorForUpdateSql).toContain("FOR UPDATE");
    expect(enterpriseInvitationCreateSessionForUpdateSql).toContain(
      "sessions.expires_at > statement_timestamp()"
    );
    expect(enterpriseInvitationCreateSessionForUpdateSql).toContain("sessions.token_hash = $4");
    expect(enterpriseInvitationCreateSessionForUpdateSql).toContain("FOR UPDATE OF sessions");
    expect(enterpriseInvitationCreateRolesForUpdateSql).toContain("FOR UPDATE");
    expect(enterpriseInvitationCreatePermissionForUpdateSql).toContain("FOR UPDATE");
    expect(client.query).toHaveBeenNthCalledWith(
      2,
      enterpriseInvitationCreateSessionForUpdateSql,
      [tenantId, userId, actor.sessionId, actor.sessionTokenHash]
    );
    expect(client.query).toHaveBeenNthCalledWith(
      4,
      enterpriseInvitationCreatePermissionForUpdateSql,
      [tenantId, ["owner"]]
    );
  });

  it.each([
    ["actor", { actorRows: [] }],
    ["session", { sessionRows: [] }],
    ["roles", { roleRows: [] }],
    ["permission", {
      permissionRows: [{
        external_key: "owner",
        payload: { permissions: ["enterprise.read"] }
      }]
    }]
  ] as const)("fails closed when live %s authority is absent", async (_name, overrides) => {
    await expect(verifyEnterpriseInvitationCreateAuthorizationInTransaction({
      actor,
      client: clientWith(overrides as never),
      tenantId
    })).rejects.toMatchObject({
      message: "Invitation creation authorization changed concurrently.",
      status: 409
    });
  });

  it("fails closed before querying when the request carries no verified session digest", async () => {
    const client = clientWith();

    await expect(verifyEnterpriseInvitationCreateAuthorizationInTransaction({
      actor: { ...actor, sessionTokenHash: undefined },
      client,
      tenantId
    })).rejects.toMatchObject({ status: 409 });
    expect(client.query).not.toHaveBeenCalled();
  });
});
