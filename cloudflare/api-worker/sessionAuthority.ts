import type { QueryResultRow } from "pg";
import type { PostgresClientLike } from "./postgresTransaction";
import { isoTimestamp, nonEmptyString } from "./requestPrimitives";
import {
  requestSessionProof,
  workerSessionTokenHash,
  workerSessionTokenPayload,
  type WorkerSessionTokenPayload
} from "./sessionPrimitives";

export const workerSessionAuthoritySql = `
SELECT sessions.external_key, sessions.status, sessions.expires_at, sessions.revoked_at,
  sessions.token_hash, users.id::text AS user_id, users.name AS user_name,
  users.external_key AS user_external_key, users.status AS user_status,
  user_org.external_key AS user_organization_unit_external_key,
  user_org.name AS user_organization_unit_name,
  COALESCE(array_agg(roles.role ORDER BY roles.role) FILTER (WHERE roles.role IS NOT NULL), '{}') AS roles
FROM enterprise_sessions sessions
JOIN enterprise_users users
  ON users.id = sessions.user_id
  AND users.tenant_id = sessions.tenant_id
  AND users.deleted_at IS NULL
LEFT JOIN enterprise_organization_units user_org
  ON user_org.id = users.organization_unit_id
  AND user_org.tenant_id = users.tenant_id
  AND user_org.deleted_at IS NULL
LEFT JOIN enterprise_user_roles roles
  ON roles.user_id = users.id
  AND roles.tenant_id = sessions.tenant_id
WHERE sessions.tenant_id = $1
  AND sessions.token_hash = $2
  AND sessions.status = 'active'
  AND sessions.revoked_at IS NULL
  AND sessions.expires_at > now()
GROUP BY sessions.id, users.id, user_org.id
LIMIT 1
`;

export const workerRolePermissionSql = `
SELECT EXISTS (
  SELECT 1
  FROM enterprise_operational_records permissions
  WHERE permissions.tenant_id = $1
    AND permissions.record_type = 'role_permission'
    AND permissions.deleted_at IS NULL
    AND permissions.external_key = ANY($2::text[])
    AND permissions.payload->'permissions' ? $3
) AS allowed
`;

export const workerRoleAnyPermissionSql = `
SELECT EXISTS (
  SELECT 1
  FROM enterprise_operational_records permissions
  WHERE permissions.tenant_id = $1
    AND permissions.record_type = 'role_permission'
    AND permissions.deleted_at IS NULL
    AND permissions.external_key = ANY($2::text[])
    AND permissions.payload->'permissions' ?| $3::text[]
) AS allowed
`;

type WorkerSessionAuthorityRow = QueryResultRow & {
  expires_at: string | Date | null;
  external_key: string | null;
  revoked_at: string | Date | null;
  roles: unknown;
  status: string | null;
  token_hash: string | null;
  user_organization_unit_external_key: string | null;
  user_organization_unit_name: string | null;
  user_external_key: string | null;
  user_id: string | null;
  user_name: string | null;
  user_status: string | null;
};

export type WorkerSessionAuthority = {
  expiresAt: string;
  externalKey: string;
  organizationUnitId?: string;
  organizationUnitName?: string;
  roles: string[];
  userExternalKey: string;
  userName: string;
  userUuid: string;
};

type SessionAuthorityErrorStatus = 401 | 403;

export type SessionAuthorityInput<Config> = {
  audience: string;
  client: PostgresClientLike;
  config: Config;
  now: Date;
  request: Request;
  sessionProof: string;
  tenantExternalKey: string;
  tenantUuid: string;
};

export type SessionAuthorityDependencies<Config> = {
  createAuthorizationError(status: SessionAuthorityErrorStatus, code: string): Error;
  enforceAppRateLimit(input: {
    authority: WorkerSessionAuthority;
    client: PostgresClientLike;
    config: Config;
    now: Date;
    request: Request;
    tenantExternalKey: string;
  }): Promise<void>;
  timestampMs(value: unknown): number | undefined;
};

export function stringArrayFromPg(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === "string" && Boolean(item.trim()))
    : [];
}

export function createSessionAuthority<Config>(
  dependencies: SessionAuthorityDependencies<Config>
) {
  function sessionAuthorityFromQueryRow(
    row: QueryResultRow
  ): WorkerSessionAuthority | undefined {
    const authority = row as WorkerSessionAuthorityRow;
    const expiresAt = isoTimestamp(authority.expires_at);
    const roles = stringArrayFromPg(authority.roles);
    const externalKey = nonEmptyString(authority.external_key);
    const organizationUnitId = nonEmptyString(authority.user_organization_unit_external_key);
    const organizationUnitName = nonEmptyString(authority.user_organization_unit_name);
    const userExternalKey = nonEmptyString(authority.user_external_key);
    const userName = nonEmptyString(authority.user_name);
    const userUuid = nonEmptyString(authority.user_id);

    if (
      authority.status !== "active" ||
      authority.user_status !== "active" ||
      authority.revoked_at !== null ||
      !authority.token_hash ||
      !externalKey ||
      !userExternalKey ||
      !userName ||
      !userUuid ||
      !expiresAt ||
      roles.length === 0 ||
      (dependencies.timestampMs(expiresAt) ?? 0) <= Date.now()
    ) {
      return undefined;
    }

    return {
      expiresAt,
      externalKey,
      ...(organizationUnitId ? { organizationUnitId } : {}),
      ...(organizationUnitName ? { organizationUnitName } : {}),
      roles,
      userExternalKey,
      userName,
      userUuid
    };
  }

  function assertTokenMatchesSessionAuthority(input: {
    audience: string;
    authority: WorkerSessionAuthority;
    payload: WorkerSessionTokenPayload | undefined;
    tenantExternalKey: string;
  }): void {
    const payloadExpiresAtMs = dependencies.timestampMs(input.payload?.expiresAt);
    const authorityExpiresAtMs = dependencies.timestampMs(input.authority.expiresAt);

    if (
      !input.payload ||
      input.payload.audience !== input.audience ||
      input.payload.sessionId !== input.authority.externalKey ||
      input.payload.userId !== input.authority.userExternalKey ||
      input.payload.tenantId !== input.tenantExternalKey ||
      !payloadExpiresAtMs ||
      !authorityExpiresAtMs ||
      payloadExpiresAtMs !== authorityExpiresAtMs ||
      payloadExpiresAtMs <= Date.now()
    ) {
      throw dependencies.createAuthorizationError(401, "enterprise_session_invalid");
    }
  }

  async function readWorkerSessionAuthority(input: {
    client: PostgresClientLike;
    sessionTokenHash: string;
    tenantUuid: string;
  }): Promise<WorkerSessionAuthority> {
    const result = await input.client.query(workerSessionAuthoritySql, [
      input.tenantUuid,
      input.sessionTokenHash
    ]);
    const authority = result.rows[0]
      ? sessionAuthorityFromQueryRow(result.rows[0])
      : undefined;

    if (!authority) {
      throw dependencies.createAuthorizationError(401, "enterprise_session_invalid");
    }

    return authority;
  }

  function requiredWorkerSessionProof(request: Request): string {
    const sessionProof = requestSessionProof(request, () =>
      dependencies.createAuthorizationError(401, "enterprise_session_invalid")
    );

    if (!sessionProof) {
      throw dependencies.createAuthorizationError(401, "enterprise_session_required");
    }

    return sessionProof;
  }

  async function assertWorkerPermission(input: {
    client: PostgresClientLike;
    permission: string;
    roles: string[];
    tenantUuid: string;
  }): Promise<void> {
    const result = await input.client.query(workerRolePermissionSql, [
      input.tenantUuid,
      input.roles,
      input.permission
    ]);

    if (result.rows[0]?.allowed !== true) {
      throw dependencies.createAuthorizationError(403, "enterprise_permission_denied");
    }
  }

  async function assertWorkerAnyPermission(input: {
    client: PostgresClientLike;
    permissions: string[];
    roles: string[];
    tenantUuid: string;
  }): Promise<void> {
    const result = await input.client.query(workerRoleAnyPermissionSql, [
      input.tenantUuid,
      input.roles,
      input.permissions
    ]);

    if (result.rows[0]?.allowed !== true) {
      throw dependencies.createAuthorizationError(403, "enterprise_permission_denied");
    }
  }

  async function authorizeWorkerSessionForRoute(
    input: SessionAuthorityInput<Config> & { permission: string }
  ): Promise<WorkerSessionAuthority> {
    const authority = await readWorkerSessionAuthority({
      client: input.client,
      sessionTokenHash: await workerSessionTokenHash(input.sessionProof),
      tenantUuid: input.tenantUuid
    });

    assertTokenMatchesSessionAuthority({
      audience: input.audience,
      authority,
      payload: workerSessionTokenPayload(input.sessionProof),
      tenantExternalKey: input.tenantExternalKey
    });
    await assertWorkerPermission({
      client: input.client,
      permission: input.permission,
      roles: authority.roles,
      tenantUuid: input.tenantUuid
    });
    await dependencies.enforceAppRateLimit({
      authority,
      client: input.client,
      config: input.config,
      now: input.now,
      request: input.request,
      tenantExternalKey: input.tenantExternalKey
    });

    return authority;
  }

  async function authorizeWorkerSessionForAnyRoute(
    input: SessionAuthorityInput<Config> & { permissions: string[] }
  ): Promise<WorkerSessionAuthority> {
    const authority = await readWorkerSessionAuthority({
      client: input.client,
      sessionTokenHash: await workerSessionTokenHash(input.sessionProof),
      tenantUuid: input.tenantUuid
    });

    assertTokenMatchesSessionAuthority({
      audience: input.audience,
      authority,
      payload: workerSessionTokenPayload(input.sessionProof),
      tenantExternalKey: input.tenantExternalKey
    });
    await assertWorkerAnyPermission({
      client: input.client,
      permissions: input.permissions,
      roles: authority.roles,
      tenantUuid: input.tenantUuid
    });
    await dependencies.enforceAppRateLimit({
      authority,
      client: input.client,
      config: input.config,
      now: input.now,
      request: input.request,
      tenantExternalKey: input.tenantExternalKey
    });

    return authority;
  }

  return {
    assertTokenMatchesSessionAuthority,
    assertWorkerPermission,
    authorizeWorkerSessionForAnyRoute,
    authorizeWorkerSessionForRoute,
    readWorkerSessionAuthority,
    requiredWorkerSessionProof
  };
}
