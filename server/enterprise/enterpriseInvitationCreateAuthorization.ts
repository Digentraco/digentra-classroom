import type { PoolClient } from "pg";
import { legacyIdToUuid } from "../db/legacyIds";
import { getPostgresPool, withPostgresTransaction } from "../db/pool";
import type { EnterpriseActor } from "./enterpriseActor";
import { EnterpriseRepositoryError } from "./enterpriseErrors";

type ActorRow = { id: string };
type RoleRow = { role: string };
type PermissionRow = {
  external_key: string;
  payload: unknown;
};

const sessionTokenHashPattern = /^sha256:[a-f0-9]{64}$/u;

export const enterpriseInvitationCreateActorForUpdateSql = `
SELECT users.id::text AS id
FROM enterprise_users users
WHERE users.tenant_id = $1
  AND users.external_key = $2
  AND users.status = 'active'
  AND users.deprovisioned_at IS NULL
  AND users.deleted_at IS NULL
LIMIT 2
FOR UPDATE OF users
`;

export const enterpriseInvitationCreateSessionForUpdateSql = `
SELECT sessions.id::text AS id
FROM enterprise_sessions sessions
WHERE sessions.tenant_id = $1
  AND sessions.user_id = $2::uuid
  AND sessions.external_key = $3
  AND sessions.token_hash = $4
  AND sessions.status = 'active'
  AND sessions.revoked_at IS NULL
  AND sessions.expires_at > statement_timestamp()
LIMIT 2
FOR UPDATE OF sessions
`;

export const enterpriseInvitationCreateRolesForUpdateSql = `
SELECT roles.role
FROM enterprise_user_roles roles
WHERE roles.tenant_id = $1
  AND roles.user_id = $2::uuid
ORDER BY roles.role
FOR UPDATE OF roles
`;

export const enterpriseInvitationCreatePermissionForUpdateSql = `
SELECT records.external_key, records.payload
FROM enterprise_operational_records records
WHERE records.tenant_id = $1
  AND records.record_type = 'role_permission'
  AND records.external_key = ANY($2::text[])
  AND records.deleted_at IS NULL
ORDER BY records.external_key
FOR UPDATE OF records
`;

function authorizationChanged(): EnterpriseRepositoryError {
  return new EnterpriseRepositoryError(
    409,
    "Invitation creation authorization changed concurrently."
  );
}

function permissionsFromPayload(value: unknown): string[] | undefined {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return undefined;
  }

  const permissions = (value as Record<string, unknown>).permissions;

  return Array.isArray(permissions) && permissions.every((item) => typeof item === "string")
    ? permissions
    : undefined;
}

export async function verifyEnterpriseInvitationCreateAuthorizationInTransaction(input: {
  actor: EnterpriseActor;
  client: PoolClient;
  tenantId: string;
}): Promise<void> {
  if (
    !input.actor.sessionId ||
    !input.actor.sessionTokenHash ||
    !sessionTokenHashPattern.test(input.actor.sessionTokenHash)
  ) {
    throw authorizationChanged();
  }

  const actorResult = await input.client.query<ActorRow>(
    enterpriseInvitationCreateActorForUpdateSql,
    [input.tenantId, input.actor.id]
  );

  if (actorResult.rows.length !== 1) {
    throw authorizationChanged();
  }

  const actorUserId = actorResult.rows[0]!.id;
  const sessionResult = await input.client.query<{ id: string }>(
    enterpriseInvitationCreateSessionForUpdateSql,
    [
      input.tenantId,
      actorUserId,
      input.actor.sessionId,
      input.actor.sessionTokenHash
    ]
  );

  if (sessionResult.rows.length !== 1) {
    throw authorizationChanged();
  }

  const rolesResult = await input.client.query<RoleRow>(
    enterpriseInvitationCreateRolesForUpdateSql,
    [input.tenantId, actorUserId]
  );
  const roles = rolesResult.rows.map((row) => row.role);

  if (
    roles.length === 0 ||
    new Set(roles).size !== roles.length ||
    roles.some((role) => !role.trim())
  ) {
    throw authorizationChanged();
  }

  const permissionsResult = await input.client.query<PermissionRow>(
    enterpriseInvitationCreatePermissionForUpdateSql,
    [input.tenantId, roles]
  );
  const permissionByRole = new Map(
    permissionsResult.rows.map((row) => [
      row.external_key,
      permissionsFromPayload(row.payload)
    ])
  );
  const hasCurrentPermission = roles.some((role) =>
    permissionByRole.get(role)?.includes("security.manage")
  );

  if (!hasCurrentPermission) {
    throw authorizationChanged();
  }
}

export async function verifyEnterpriseInvitationCreateAuthorization(input: {
  actor: EnterpriseActor;
}): Promise<void> {
  const tenantId = legacyIdToUuid("enterprise_tenant", input.actor.tenantId);

  await withPostgresTransaction(async (client) => {
    await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenantId]);
    await verifyEnterpriseInvitationCreateAuthorizationInTransaction({
      actor: input.actor,
      client,
      tenantId
    });
  }, getPostgresPool());
}
