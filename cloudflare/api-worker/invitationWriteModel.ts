import type { QueryResultRow } from "pg";
import { nonEmptyString } from "./requestPrimitives";
import { sha256Hex, timingSafeTokenMatch } from "./cryptoPrimitives";
import { enterpriseDeviceTrustLevelFromDeviceName } from "../../src/features/enterprise/enterpriseSessionSecurityPolicy";
import { assertEnterpriseSessionCredentialDelivery } from "../../src/features/enterprise/enterpriseSessionResponsePolicy";
import type { PostgresClientLike } from "./postgresTransaction";
import {
  WorkerPostgresCommittedTransactionError,
  withWorkerPostgresTransaction
} from "./postgresTransaction";
import {
  issueWorkerDatabaseSessionProof,
  workerSessionTokenHash
} from "./sessionPrimitives";
import {
  assertWorkerInvitationAcceptedPersisted,
  assertWorkerInvitationAcceptedStaffPersisted,
  assertWorkerInvitationSessionPersisted,
  invitationAcceptedAuditMetadata,
  invitationSessionCreatedAuditMetadata
} from "./invitationAcceptPrimitives";
import type {
  WorkerIdempotencyClaim,
  WorkerIdempotencyClaimInput,
  WorkerIdempotencyRecoveryWrite
} from "./idempotency";
import { runWorkerInvitationCreateIdempotency } from "./invitationCreateIdempotency";
import { runWorkerInvitationAcceptIdempotency } from "./invitationAcceptIdempotency";

/**
 * These types are shared with dozens of other still-inline monolith read
 * routes and flows (invitation read routes, roster/SSO write models, and
 * the route-level request parsers) and stay in the entrypoint; this
 * module defines its own structurally-compatible local copies instead of
 * importing the monolith's, per the "shared types stay, new module gets a
 * compatible local copy" rule (established in Slice S2).
 */
export type EnterpriseRole =
  | "owner"
  | "school_admin"
  | "curriculum_lead"
  | "teacher"
  | "student"
  | "reviewer";

export type WorkerEnterpriseInvitationStatus = "pending" | "accepted" | "revoked" | "expired";

export type WorkerEnterpriseInvitation = {
  acceptedAt?: string;
  acceptedByUserId?: string;
  createdAt: string;
  email: string;
  expiresAt: string;
  id: string;
  invitedById: string;
  invitedByName: string;
  name?: string;
  organizationUnitId?: string;
  revokedAt?: string;
  revokedByName?: string;
  roles: EnterpriseRole[];
  status: WorkerEnterpriseInvitationStatus;
  tenantId: string;
  tokenPreview: string;
};

export type WorkerCreateEnterpriseInvitationInput = {
  email: string;
  expiresInDays: number;
  name?: string;
  organizationUnitId?: string;
  roles: EnterpriseRole[];
};

export type WorkerInvitationCreationResponse = {
  replayed: boolean;
  responseBody: {
    result: {
      acceptanceCode: string;
      invitation: Omit<WorkerEnterpriseInvitation, "tokenPreview">;
    };
    success: true;
  };
  responseStatus: 201;
};

export type WorkerAcceptEnterpriseInvitationInput = {
  acceptanceCode: string;
  deviceName: string;
  invitationId: string;
};

export type InvitationRateLimitConfig = {
  workerAppRateLimitMax: number;
  workerAppRateLimitStore: "disabled" | "postgres";
  workerAppRateLimitWindowMs: number;
};

export type WorkerInvitationOrganizationUnit = {
  externalKey: string;
  name: string;
  status: string;
  type: string;
  uuid: string;
};

export type WorkerInvitationExistingStaff = {
  createdAt: string;
  email: string;
  externalKey: string;
  metadata: Record<string, unknown>;
  name: string;
  organizationUnitId?: string;
  roles: EnterpriseRole[];
  status: "active" | "invited" | "suspended" | "deprovisioned";
  userUuid: string;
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

export type WorkerAuditAuthority = {
  expiresAt?: string;
  externalKey?: string;
  organizationUnitId?: string;
  organizationUnitName?: string;
  roles: string[];
  userExternalKey: string;
  userName: string;
  userUuid?: string;
};

export type EnterpriseDeviceTrustLevel = "managed" | "trusted" | "untrusted";
export type EnterpriseSessionStatus = "active" | "revoked" | "expired";

export type EnterpriseSession = {
  createdAt: string;
  deviceName: string;
  deviceTrustAttestedAt?: string;
  deviceTrustLevel?: EnterpriseDeviceTrustLevel;
  expiresAt: string;
  id: string;
  ipAddress: string;
  lastSeenAt: string;
  reauthRequiredAt?: string;
  revokedAt?: string;
  roles: EnterpriseRole[];
  status: EnterpriseSessionStatus;
  tenantId: string;
  userEmail?: string;
  userId: string;
  userName: string;
};

/**
 * `InvitationTenantProfile` only needs the two fields this module's own
 * logic branches on; the rest of the procurement tenant profile shape is
 * opaque and stays behind the injected `tenantProfileFromRow`/
 * `assertInvitationEmailDomain` pair.
 */
export type InvitationTenantProfile = {
  ssoEnforcedForStaff: boolean;
  ssoStatus: string;
};

const workerEnterpriseInvitationStatuses = new Set<WorkerEnterpriseInvitationStatus>([
  "accepted",
  "expired",
  "pending",
  "revoked"
]);

const enterpriseInvitationAuthoritySelectColumns = `
  invitations.external_key,
  invitations.email::text AS email,
  invitations.name,
  invitations.roles,
  invitations.status,
  invitations.token_preview,
  invitations.expires_at,
  invitations.accepted_at,
  invitations.revoked_at,
  invitations.metadata,
  invitations.created_at,
  organization_units.external_key AS organization_unit_external_key,
  invited_by.external_key AS invited_by_external_key,
  COALESCE(invitations.metadata->>'invitedByName', invited_by.name) AS invited_by_name,
  accepted_by.external_key AS accepted_by_external_key
`;
const enterpriseInvitationAuthorityJoins = `
LEFT JOIN enterprise_organization_units organization_units
  ON organization_units.id = invitations.organization_unit_id
  AND organization_units.tenant_id = invitations.tenant_id
  AND organization_units.deleted_at IS NULL
LEFT JOIN enterprise_users invited_by
  ON invited_by.id = invitations.invited_by_user_id
  AND invited_by.tenant_id = invitations.tenant_id
  AND invited_by.deleted_at IS NULL
LEFT JOIN enterprise_users accepted_by
  ON accepted_by.id = invitations.accepted_by_user_id
  AND accepted_by.tenant_id = invitations.tenant_id
  AND accepted_by.deleted_at IS NULL
`;
const enterpriseInvitationForRevokeForUpdateSql = `
SELECT ${enterpriseInvitationAuthoritySelectColumns}
FROM enterprise_invitations invitations
${enterpriseInvitationAuthorityJoins}
WHERE invitations.tenant_id = $1
  AND invitations.external_key = $2
  AND invitations.deleted_at IS NULL
FOR UPDATE OF invitations
`;
const enterpriseInvitationForAcceptForUpdateSql = `
/* enterprise_invitation_accept_for_update */
SELECT ${enterpriseInvitationAuthoritySelectColumns}
FROM enterprise_invitations invitations
${enterpriseInvitationAuthorityJoins}
WHERE invitations.tenant_id = $1
  AND invitations.external_key = $2
  AND invitations.deleted_at IS NULL
FOR UPDATE OF invitations
`;
const enterpriseInvitationExistingPendingForUpdateSql = `
SELECT ${enterpriseInvitationAuthoritySelectColumns}
FROM enterprise_invitations invitations
${enterpriseInvitationAuthorityJoins}
WHERE invitations.tenant_id = $1
  AND lower(invitations.email::text) = $2
  AND invitations.status = 'pending'
  AND invitations.deleted_at IS NULL
ORDER BY invitations.created_at DESC, invitations.external_key ASC
LIMIT 1
FOR UPDATE OF invitations
`;
const enterpriseInvitationUserUpsertSql = `
INSERT INTO enterprise_users (
  id, tenant_id, organization_unit_id, external_key, email, name,
  user_type, status, metadata, created_at, updated_at, deprovisioned_at,
  deleted_at
)
VALUES (
  $1::uuid, $2::uuid, $3::uuid, $4, $5, $6,
  'staff', 'invited', $7::jsonb, $8::timestamptz, $8::timestamptz, NULL,
  NULL
)
ON CONFLICT (id) DO UPDATE SET
  organization_unit_id = EXCLUDED.organization_unit_id,
  external_key = EXCLUDED.external_key,
  email = EXCLUDED.email,
  name = EXCLUDED.name,
  user_type = 'staff',
  status = 'invited',
  metadata = enterprise_users.metadata || EXCLUDED.metadata,
  updated_at = EXCLUDED.updated_at,
  deprovisioned_at = NULL,
  deleted_at = NULL
RETURNING id::text AS user_uuid, external_key, email::text AS email,
  name, status, metadata, created_at
`;
const enterpriseInvitationAcceptUserUpsertSql = `
/* enterprise_invitation_accept_user_upsert */
INSERT INTO enterprise_users (
  id, tenant_id, organization_unit_id, external_key, email, name,
  user_type, status, metadata, created_at, updated_at, deprovisioned_at,
  deleted_at
)
VALUES (
  $1::uuid, $2::uuid, $3::uuid, $4, $5, $6,
  'staff', 'active', $7::jsonb, $8::timestamptz, $8::timestamptz, NULL,
  NULL
)
ON CONFLICT (id) DO UPDATE SET
  organization_unit_id = EXCLUDED.organization_unit_id,
  external_key = EXCLUDED.external_key,
  email = EXCLUDED.email,
  name = EXCLUDED.name,
  user_type = 'staff',
  status = 'active',
  metadata = enterprise_users.metadata || EXCLUDED.metadata,
  updated_at = EXCLUDED.updated_at,
  deprovisioned_at = NULL,
  deleted_at = NULL
RETURNING id::text AS user_uuid, external_key, email::text AS email,
  name, status, metadata, created_at
`;
const enterpriseInvitationCreateSql = `
WITH inserted AS (
  INSERT INTO enterprise_invitations (
    id, tenant_id, organization_unit_id, invited_by_user_id,
    accepted_by_user_id, external_key, email, name, roles, status,
    token_preview, expires_at, accepted_at, revoked_at, metadata,
    created_at, updated_at, deleted_at
  )
  VALUES (
    $1::uuid, $2::uuid, $3::uuid, $4::uuid,
    NULL, $5, $6, $7, $8::jsonb, 'pending',
    $9, $10::timestamptz, NULL, NULL, $11::jsonb,
    $12::timestamptz, $12::timestamptz, NULL
  )
  RETURNING *
)
SELECT ${enterpriseInvitationAuthoritySelectColumns}
FROM inserted invitations
${enterpriseInvitationAuthorityJoins}
`;
const enterpriseInvitationRevokeSql = `
WITH updated AS (
  UPDATE enterprise_invitations
  SET status = 'revoked',
    accepted_by_user_id = NULL,
    accepted_at = NULL,
    revoked_at = $3::timestamptz,
    metadata = metadata || $4::jsonb,
    updated_at = $3::timestamptz
  WHERE tenant_id = $1
    AND external_key = $2
    AND status = 'pending'
    AND deleted_at IS NULL
  RETURNING *
)
SELECT ${enterpriseInvitationAuthoritySelectColumns}
FROM updated invitations
${enterpriseInvitationAuthorityJoins}
`;
const enterpriseInvitationAcceptSql = `
/* enterprise_invitation_accept_update */
WITH updated AS (
  UPDATE enterprise_invitations
  SET status = 'accepted',
    accepted_by_user_id = $3::uuid,
    accepted_at = $4::timestamptz,
    revoked_at = NULL,
    metadata = metadata || $5::jsonb,
    updated_at = $4::timestamptz
  WHERE tenant_id = $1
    AND external_key = $2
    AND status = 'pending'
    AND deleted_at IS NULL
  RETURNING *
)
SELECT ${enterpriseInvitationAuthoritySelectColumns}
FROM updated invitations
${enterpriseInvitationAuthorityJoins}
`;
const enterpriseInvitationExpireSql = `
/* enterprise_invitation_expire_update */
WITH updated AS (
  UPDATE enterprise_invitations
  SET status = 'expired',
    accepted_by_user_id = NULL,
    accepted_at = NULL,
    revoked_at = NULL,
    metadata = metadata || $3::jsonb,
    updated_at = $4::timestamptz
  WHERE tenant_id = $1
    AND external_key = $2
    AND status = 'pending'
    AND deleted_at IS NULL
  RETURNING *
)
SELECT ${enterpriseInvitationAuthoritySelectColumns}
FROM updated invitations
${enterpriseInvitationAuthorityJoins}
`;
const enterpriseInvitationAcceptSessionInsertSql = `
/* enterprise_invitation_accept_session_insert */
WITH inserted AS (
  INSERT INTO enterprise_sessions (
    id, tenant_id, user_id, external_key, status, device_name, ip_address,
    user_agent, created_at, last_seen_at, expires_at, revoked_at, token_hash,
    metadata
  )
  VALUES (
    $1::uuid, $2::uuid, $3::uuid, $4, 'active', $5, $6::inet,
    $7, $8::timestamptz, $8::timestamptz, $9::timestamptz, NULL, $10,
    $11::jsonb
  )
  RETURNING *
)
SELECT inserted.external_key, $12::text AS tenant_external_key,
  users.external_key AS user_external_key, users.name AS user_name,
  users.email AS user_email,
  COALESCE(inserted.metadata->'roles', '[]'::jsonb) AS roles,
  inserted.device_name,
  inserted.metadata->>'deviceTrustLevel' AS device_trust_level,
  inserted.metadata->>'deviceTrustAttestedAt' AS device_trust_attested_at,
  inserted.ip_address::text AS ip_address, inserted.status,
  inserted.created_at, inserted.last_seen_at, inserted.expires_at,
  inserted.revoked_at, inserted.metadata
FROM inserted
JOIN enterprise_users users
  ON users.id = inserted.user_id
  AND users.tenant_id = inserted.tenant_id
  AND users.deleted_at IS NULL
`;
const enterpriseInvitationAcceptReplaySessionAuthoritySql = `
/* enterprise_invitation_accept_replay_session_authority */
SELECT sessions.external_key,
  $5::text AS tenant_external_key, users.external_key AS user_external_key,
  users.name AS user_name, users.email AS user_email,
  COALESCE(sessions.metadata->'roles', '[]'::jsonb) AS roles,
  sessions.device_name,
  sessions.metadata->>'deviceTrustLevel' AS device_trust_level,
  sessions.metadata->>'deviceTrustAttestedAt' AS device_trust_attested_at,
  sessions.ip_address::text AS ip_address, sessions.user_agent,
  sessions.status, sessions.created_at, sessions.last_seen_at,
  sessions.expires_at, sessions.revoked_at, sessions.metadata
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
WHERE sessions.tenant_id = $1::uuid
  AND sessions.external_key = $2
  AND sessions.token_hash = $4
  AND sessions.status = 'active'
  AND sessions.revoked_at IS NULL
  AND sessions.expires_at > statement_timestamp()
  AND sessions.metadata->>'invitationId' = invitations.external_key
LIMIT 2
FOR UPDATE OF sessions, users, invitations
`;

function invitationStatus(value: unknown): WorkerEnterpriseInvitationStatus {
  const status = nonEmptyString(value);

  if (!status || !workerEnterpriseInvitationStatuses.has(status as WorkerEnterpriseInvitationStatus)) {
    throw new Error("invitation_status_invalid");
  }

  return status as WorkerEnterpriseInvitationStatus;
}

function generatedWorkerInvitationExternalKey(now: Date): string {
  return `invite_${now.getTime()}_${crypto.randomUUID().replace(/-/g, "").slice(0, 8)}`;
}

function generatedWorkerInvitationCode(): string {
  const bytes = new Uint8Array(16);

  crypto.getRandomValues(bytes);

  return [...bytes]
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("")
    .toUpperCase();
}

async function invitationAcceptanceCodeDigest(code: string): Promise<string> {
  return `sha256:${await sha256Hex(code.trim().toUpperCase())}`;
}

function invitationCodeDigestIsCanonical(value: string): boolean {
  return /^sha256:[a-f0-9]{64}$/.test(value);
}

function invitationAdditionalSeatCount(
  existingStaff: WorkerInvitationExistingStaff | undefined
): number {
  if (!existingStaff) {
    return 1;
  }

  return existingStaff.status === "active" || existingStaff.status === "invited" ? 0 : 1;
}

function invitationCreatedAuditMetadata(
  invitation: WorkerEnterpriseInvitation
): Record<string, string | number | boolean | null> {
  return {
    email: invitation.email,
    expiresAt: invitation.expiresAt,
    organizationUnitId: invitation.organizationUnitId ?? null,
    roles: invitation.roles.join(",")
  };
}

function invitationRevokedAuditMetadata(
  invitation: WorkerEnterpriseInvitation
): Record<string, string | number | boolean | null> {
  return {
    email: invitation.email,
    previousStatus: invitation.status
  };
}

/**
 * Every dependency below is shared with dozens of other still-inline
 * monolith read routes and flows (invitation read routes, the S9 SSO
 * session write model, and the S11 roster identity write model all reuse
 * the same row parsers, SQL strings, and assertion helpers), so it
 * follows the same shared-dependency-injection pattern used by every
 * prior write-model slice. `planUsage` and the plan-usage operational
 * record row are typed as `unknown` because this module never reads
 * their fields directly.
 */
export type InvitationWriteModelDependencies<Config extends InvitationRateLimitConfig> = {
  appendAuditLogEntry(input: {
    action: string;
    authority: WorkerAuditAuthority;
    client: PostgresClientLike;
    createdAt: Date;
    entityId: string;
    entityType: string;
    metadata: Record<string, string | number | boolean | null>;
    request: Request;
    requestId: string;
    tenantExternalKey: string;
    tenantUuid: string;
  }): Promise<unknown>;
  assertInvitationEmailDomain(input: {
    email: string;
    tenantProfile: InvitationTenantProfile;
  }): void;
  assertInvitationOrganizationUnitAllowed(input: {
    organizationUnit: WorkerInvitationOrganizationUnit | undefined;
    requestedOrganizationUnitId?: string;
  }): WorkerInvitationOrganizationUnit | undefined;
  assertInvitationSeatCapacity(input: {
    additionalSeats: number;
    organizationUnitId?: string;
    planUsage: unknown;
  }): void;
  authorizeWorkerSessionForRoute(input: {
    audience: string;
    client: PostgresClientLike;
    config: Config;
    now: Date;
    permission: "security.manage";
    request: Request;
    sessionProof: string;
    tenantExternalKey: string;
    tenantUuid: string;
  }): Promise<WorkerSessionAuthority>;
  claimWorkerIdempotencyKey(input: WorkerIdempotencyClaimInput): Promise<WorkerIdempotencyClaim>;
  completeWorkerIdempotencyKey(input: {
    client: PostgresClientLike;
    leaseGeneration: string;
    recordId: string;
    recovery?: WorkerIdempotencyRecoveryWrite;
    responseBody: Record<string, unknown>;
    responseStatus: number;
    tenantUuid: string;
  }): Promise<void>;
  failWorkerIdempotencyKey(input: {
    client: PostgresClientLike;
    error: unknown;
    leaseGeneration: string;
    recordId: string;
    tenantUuid: string;
  }): Promise<void>;
  createAuthorizationError(status: 403 | 404 | 409 | 429 | 503, code: string): Error;
  emailLockSql: string;
  enterpriseSessionFromRow(row: QueryResultRow, tenantExternalKey: string): EnterpriseSession;
  enforceInvitationFailureRateLimit(input: {
    client: PostgresClientLike;
    config: Config;
    invitationId: string;
    now: Date;
    recoveryEncryptionKey?: string;
    request: Request;
    tenantExternalKey: string;
  }): Promise<void>;
  enforceRateLimit(input: {
    client: PostgresClientLike;
    config: Config;
    now: Date;
    operation: "invitation-accept";
    request: Request;
    tenantExternalKey: string;
  }): Promise<void>;
  existingStaffForUpdateSql: string;
  existingStaffFromRow(row: QueryResultRow | undefined): WorkerInvitationExistingStaff | undefined;
  generatedInvitedTeacherExternalKey(now: Date): string;
  invitationMetadata(value: unknown): Record<string, unknown>;
  invitationOrganizationUnitForUpdateSql: string;
  invitationOrganizationUnitFromRow(
    row: QueryResultRow | undefined
  ): WorkerInvitationOrganizationUnit | undefined;
  invitationRoles(value: unknown): EnterpriseRole[];
  invitationRowIso(value: unknown, authorityName: string): string;
  invitationRowOptionalIso(value: unknown, authorityName: string): string | undefined;
  invitationRowOptionalText(
    value: unknown,
    authorityName: string,
    maxLength?: number
  ): string | undefined;
  invitationRowText(value: unknown, authorityName: string, maxLength?: number): string;
  operationalRecordRowFromQueryRow(row: QueryResultRow, fallbackRecordType: string): unknown;
  planUsageFromRow(row: unknown, tenantExternalKey: string): Promise<unknown>;
  planUsageSql: string;
  requestIpAddressForSession(request: Request): string | null;
  requestUserAgentForAudit(request: Request): string | null;
  requiredSessionProof(request: Request): string;
  serviceName: string;
  tenantExternalKeyToUuid(scope: string, externalKey: string | undefined): Promise<string>;
  tenantProfileFromRow(
    row: QueryResultRow | undefined,
    tenantExternalKey: string
  ): InvitationTenantProfile;
  tenantProfileSql: string;
  timestampMs(value: unknown): number | undefined;
  userRoleFromRow(row: QueryResultRow): EnterpriseRole;
  userRolesDeleteSql: string;
  userRolesInsertSql: string;
  workerEnterpriseRequestHash(input: {
    body: unknown;
    operationKey: string;
    requestMethod: string;
    requestPath: string;
  }): Promise<string>;
  workerIdempotencyKeyFromRequest(request: Request): string;
};

export function createInvitationWriteModel<Config extends InvitationRateLimitConfig>(
  dependencies: InvitationWriteModelDependencies<Config>
): {
  acceptEnterpriseInvitationInPostgres(input: {
    audience: string;
    config: Config;
    connectionString: string;
    createPostgresClient(connectionString: string): PostgresClientLike;
    now: Date;
    recoveryEncryptionKey?: string;
    request: Request;
    requestBody: WorkerAcceptEnterpriseInvitationInput;
    requestId: string;
    tenantExternalKey: string;
  }): Promise<{
    invitation: WorkerEnterpriseInvitation;
    session: EnterpriseSession;
    sessionToken: string;
  }>;
  createEnterpriseInvitationInPostgres(input: {
    audience: string;
    config: Config;
    connectionString: string;
    createPostgresClient(connectionString: string): PostgresClientLike;
    now: Date;
    request: Request;
    requestBody: WorkerCreateEnterpriseInvitationInput;
    recoveryEncryptionKey?: string;
    requestId: string;
    tenantExternalKey: string;
  }): Promise<WorkerInvitationCreationResponse>;
  revokeEnterpriseInvitationInPostgres(input: {
    audience: string;
    config: Config;
    connectionString: string;
    createPostgresClient(connectionString: string): PostgresClientLike;
    invitationId: string;
    now: Date;
    request: Request;
    requestId: string;
    tenantExternalKey: string;
  }): Promise<WorkerEnterpriseInvitation>;
} {
  function assertInvitationLifecycleIntegrity(input: {
    acceptedAt?: string;
    acceptedByUserId?: string;
    createdAt: string;
    expiresAt: string;
    revokedAt?: string;
    status: WorkerEnterpriseInvitationStatus;
  }): void {
    const createdAtMs = dependencies.timestampMs(input.createdAt);
    const expiresAtMs = dependencies.timestampMs(input.expiresAt);
    const acceptedAtMs = input.acceptedAt ? dependencies.timestampMs(input.acceptedAt) : undefined;
    const revokedAtMs = input.revokedAt ? dependencies.timestampMs(input.revokedAt) : undefined;

    if (
      createdAtMs === undefined ||
      expiresAtMs === undefined ||
      expiresAtMs <= createdAtMs ||
      (acceptedAtMs !== undefined && (acceptedAtMs < createdAtMs || acceptedAtMs > expiresAtMs)) ||
      (revokedAtMs !== undefined && revokedAtMs < createdAtMs)
    ) {
      throw dependencies.createAuthorizationError(409, "invitation_temporal_integrity_violation");
    }

    if (
      (input.status === "accepted" &&
        (!input.acceptedAt || !input.acceptedByUserId || input.revokedAt)) ||
      (input.status === "revoked" &&
        (input.acceptedAt || input.acceptedByUserId || !input.revokedAt)) ||
      ((input.status === "pending" || input.status === "expired") &&
        (input.acceptedAt || input.acceptedByUserId || input.revokedAt))
    ) {
      throw dependencies.createAuthorizationError(409, "invitation_lifecycle_integrity_violation");
    }
  }

  function workerEnterpriseInvitationFromRow(input: {
    row: QueryResultRow;
    tenantExternalKey: string;
  }): WorkerEnterpriseInvitation {
    const metadata = dependencies.invitationMetadata(input.row.metadata);

    let status: WorkerEnterpriseInvitationStatus;

    try {
      status = invitationStatus(input.row.status);
    } catch {
      throw dependencies.createAuthorizationError(409, "invitation_status_invalid");
    }

    const acceptedAt = dependencies.invitationRowOptionalIso(
      input.row.accepted_at,
      "invitation_accepted_at"
    );
    const acceptedByUserId = dependencies.invitationRowOptionalText(
      input.row.accepted_by_external_key,
      "invitation_accepted_by_user_id",
      160
    );
    const revokedAt = dependencies.invitationRowOptionalIso(input.row.revoked_at, "invitation_revoked_at");
    const createdAt = dependencies.invitationRowIso(input.row.created_at, "invitation_created_at");
    const expiresAt = dependencies.invitationRowIso(input.row.expires_at, "invitation_expires_at");
    const revokedByName = dependencies.invitationRowOptionalText(
      metadata.revokedByName,
      "invitation_revoked_by_name",
      120
    );
    const invitation = {
      ...(acceptedAt ? { acceptedAt } : {}),
      ...(acceptedByUserId ? { acceptedByUserId } : {}),
      createdAt,
      email: dependencies.invitationRowText(input.row.email, "invitation_email", 320),
      expiresAt,
      id: dependencies.invitationRowText(input.row.external_key, "invitation_external_key", 160),
      invitedById: dependencies.invitationRowText(
        input.row.invited_by_external_key,
        "invitation_invited_by_id",
        160
      ),
      invitedByName: dependencies.invitationRowText(
        input.row.invited_by_name,
        "invitation_invited_by_name",
        120
      ),
      ...(dependencies.invitationRowOptionalText(input.row.name, "invitation_name", 120)
        ? { name: dependencies.invitationRowOptionalText(input.row.name, "invitation_name", 120) }
        : {}),
      ...(dependencies.invitationRowOptionalText(
        input.row.organization_unit_external_key,
        "invitation_organization_unit_id",
        160
      )
        ? {
            organizationUnitId: dependencies.invitationRowOptionalText(
              input.row.organization_unit_external_key,
              "invitation_organization_unit_id",
              160
            )
          }
        : {}),
      ...(revokedAt ? { revokedAt } : {}),
      ...(revokedByName ? { revokedByName } : {}),
      roles: dependencies.invitationRoles(input.row.roles),
      status,
      tenantId: input.tenantExternalKey,
      tokenPreview: dependencies.invitationRowText(input.row.token_preview, "invitation_token_preview", 160)
    };

    assertInvitationLifecycleIntegrity(invitation);

    return invitation;
  }

  function assertWorkerInvitationCreationAllowed(input: {
    existingPendingInvitation?: WorkerEnterpriseInvitation;
    existingStaff?: WorkerInvitationExistingStaff;
  }): void {
    if (input.existingPendingInvitation) {
      throw dependencies.createAuthorizationError(409, "invitation_pending_duplicate");
    }

    if (input.existingStaff?.status === "active") {
      throw dependencies.createAuthorizationError(409, "staff_seat_already_active");
    }
  }

  function assertWorkerInvitationStaffPersisted(input: {
    email: string;
    row: QueryResultRow | undefined;
    staffExternalKey: string;
  }): void {
    if (
      !input.row ||
      input.row.external_key !== input.staffExternalKey ||
      String(input.row.email).toLowerCase() !== input.email ||
      input.row.status !== "invited"
    ) {
      throw dependencies.createAuthorizationError(409, "invitation_staff_not_persisted");
    }

    const metadata = dependencies.invitationMetadata(input.row.metadata);

    if (metadata.source !== "worker.invitation") {
      throw dependencies.createAuthorizationError(409, "invitation_staff_not_persisted");
    }
  }

  function assertWorkerInvitationPersisted(input: {
    email: string;
    expiresAt: string;
    invitation: WorkerEnterpriseInvitation | undefined;
    invitationId: string;
    roles: EnterpriseRole[];
  }): WorkerEnterpriseInvitation {
    if (
      !input.invitation ||
      input.invitation.id !== input.invitationId ||
      input.invitation.email !== input.email ||
      input.invitation.expiresAt !== input.expiresAt ||
      input.invitation.status !== "pending" ||
      input.invitation.roles.length !== input.roles.length ||
      input.invitation.roles.some((role, index) => role !== input.roles[index])
    ) {
      throw dependencies.createAuthorizationError(409, "invitation_create_not_persisted");
    }

    return input.invitation;
  }

  function assertInvitationRevocable(input: { invitation: WorkerEnterpriseInvitation; now: Date }): void {
    if (input.invitation.status !== "pending") {
      throw dependencies.createAuthorizationError(409, "invitation_not_revocable");
    }

    if (dependencies.timestampMs(input.invitation.createdAt)! > input.now.getTime()) {
      throw dependencies.createAuthorizationError(409, "invitation_temporal_integrity_violation");
    }
  }

  function assertInvitationRevokePersisted(input: {
    invitation: WorkerEnterpriseInvitation | undefined;
    invitationId: string;
    revokedAt: string;
    revokedByName: string;
  }): WorkerEnterpriseInvitation {
    if (
      !input.invitation ||
      input.invitation.id !== input.invitationId ||
      input.invitation.status !== "revoked" ||
      input.invitation.revokedAt !== input.revokedAt ||
      input.invitation.revokedByName !== input.revokedByName
    ) {
      throw dependencies.createAuthorizationError(409, "invitation_revoke_not_persisted");
    }

    return input.invitation;
  }

  function invitationAcceptPersistenceError(code: string): Error {
    return dependencies.createAuthorizationError(409, code);
  }

  async function assertInvitationAcceptanceCode(input: {
    client: PostgresClientLike;
    config: Config;
    invitationId: string;
    now: Date;
    providedCode: string;
    request: Request;
    storedDigest: string;
    tenantExternalKey: string;
  }): Promise<void> {
    if (!invitationCodeDigestIsCanonical(input.storedDigest)) {
      throw dependencies.createAuthorizationError(
        409,
        "invitation_code_authority_invalid"
      );
    }

    const providedDigest = await invitationAcceptanceCodeDigest(
      input.providedCode
    );

    if (await timingSafeTokenMatch(providedDigest, input.storedDigest)) {
      return;
    }

    await dependencies.enforceInvitationFailureRateLimit({
      client: input.client,
      config: input.config,
      invitationId: input.invitationId,
      now: input.now,
      request: input.request,
      tenantExternalKey: input.tenantExternalKey
    });
    throw new WorkerPostgresCommittedTransactionError(
      dependencies.createAuthorizationError(403, "invitation_code_invalid")
    );
  }

  async function validateAcceptedInvitationSessionCredential(input: {
    client: PostgresClientLike;
    invitationId: string;
    sessionId: string;
    sessionToken: string;
    tenantExternalKey: string;
    tenantUuid: string;
  }): Promise<{
    invitation: WorkerEnterpriseInvitation;
    session: EnterpriseSession;
    sessionToken: string;
  }> {
    const invitationResult = await input.client.query(
      enterpriseInvitationForAcceptForUpdateSql,
      [input.tenantUuid, input.invitationId]
    );
    const invitation = invitationResult.rows[0]
      ? workerEnterpriseInvitationFromRow({
          row: invitationResult.rows[0],
          tenantExternalKey: input.tenantExternalKey
        })
      : undefined;

    if (
      !invitation ||
      invitation.id !== input.invitationId ||
      invitation.status !== "accepted" ||
      !invitation.acceptedByUserId
    ) {
      throw dependencies.createAuthorizationError(
        409,
        "invitation_accept_replay_invitation_unavailable"
      );
    }

    const sessionResult = await input.client.query(
      enterpriseInvitationAcceptReplaySessionAuthoritySql,
      [
        input.tenantUuid,
        input.sessionId,
        input.invitationId,
        await workerSessionTokenHash(input.sessionToken),
        input.tenantExternalKey
      ]
    );

    if (sessionResult.rows.length !== 1) {
      throw dependencies.createAuthorizationError(
        409,
        "invitation_accept_replay_session_unavailable"
      );
    }

    const session = dependencies.enterpriseSessionFromRow(
      sessionResult.rows[0]!,
      input.tenantExternalKey
    );

    if (
      session.id !== input.sessionId ||
      session.tenantId !== input.tenantExternalKey ||
      session.userId !== invitation.acceptedByUserId ||
      session.status !== "active"
    ) {
      throw dependencies.createAuthorizationError(
        409,
        "invitation_accept_replay_session_authority_mismatch"
      );
    }

    return {
      invitation,
      session,
      sessionToken: input.sessionToken
    };
  }
  async function createEnterpriseInvitationInPostgres(input: {
    audience: string;
    config: Config;
    connectionString: string;
    createPostgresClient(connectionString: string): PostgresClientLike;
    now: Date;
    request: Request;
    requestBody: WorkerCreateEnterpriseInvitationInput;
    recoveryEncryptionKey?: string;
    requestId: string;
    tenantExternalKey: string;
  }): Promise<WorkerInvitationCreationResponse> {
    const sessionProof = dependencies.requiredSessionProof(input.request);
    const tenantUuid = await dependencies.tenantExternalKeyToUuid(
      "enterprise_tenant",
      input.tenantExternalKey
    );

    return withWorkerPostgresTransaction({
      serviceName: dependencies.serviceName,
      clientEndError: "invitation_create_write_model_client_end_failed",
      connectionString: input.connectionString,
      createPostgresClient: input.createPostgresClient,
      rollbackError: "invitation_create_write_model_rollback_failed",
      run: async (client) => {
        await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenantUuid]);
        const authority = await dependencies.authorizeWorkerSessionForRoute({
          audience: input.audience,
          client,
          config: input.config,
          now: input.now,
          permission: "security.manage",
          request: input.request,
          sessionProof,
          tenantExternalKey: input.tenantExternalKey,
          tenantUuid
        });

        return runWorkerInvitationCreateIdempotency<WorkerEnterpriseInvitation>({
          actorExternalKey: authority.userExternalKey,
          actorUserUuid: authority.userUuid,
          assertReplayInvitationAuthority: async ({ acceptanceCode, invitation }) => {
            const replayAuthorityResult = await client.query(
              enterpriseInvitationForAcceptForUpdateSql,
              [tenantUuid, invitation.id]
            );
            const replayAuthority = replayAuthorityResult.rows[0]
              ? workerEnterpriseInvitationFromRow({
                  row: replayAuthorityResult.rows[0],
                  tenantExternalKey: input.tenantExternalKey
                })
              : undefined;
            const acceptanceCodeDigest = await invitationAcceptanceCodeDigest(acceptanceCode);

            if (
              replayAuthorityResult.rows.length !== 1 ||
              !replayAuthority ||
              replayAuthority.id !== invitation.id ||
              replayAuthority.tenantId !== invitation.tenantId ||
              replayAuthority.email !== invitation.email ||
              replayAuthority.name !== invitation.name ||
              replayAuthority.organizationUnitId !== invitation.organizationUnitId ||
              replayAuthority.status !== "pending" ||
              invitation.status !== "pending" ||
              replayAuthority.createdAt !== invitation.createdAt ||
              replayAuthority.expiresAt !== invitation.expiresAt ||
              replayAuthority.invitedById !== invitation.invitedById ||
              replayAuthority.invitedByName !== invitation.invitedByName ||
              replayAuthority.acceptedAt !== undefined ||
              replayAuthority.acceptedByUserId !== undefined ||
              replayAuthority.revokedAt !== undefined ||
              replayAuthority.revokedByName !== undefined ||
              replayAuthority.roles.length !== invitation.roles.length ||
              replayAuthority.roles.some((role, index) => role !== invitation.roles[index]) ||
              !(await timingSafeTokenMatch(acceptanceCodeDigest, replayAuthority.tokenPreview))
            ) {
              throw dependencies.createAuthorizationError(
                409,
                "invitation_credential_recovery_authority_mismatch"
              );
            }
          },
          claimWorkerIdempotencyKey: dependencies.claimWorkerIdempotencyKey,
          client,
          completeWorkerIdempotencyKey: dependencies.completeWorkerIdempotencyKey,
          createAuthorizationError(status, code) {
            return dependencies.createAuthorizationError(status, code);
          },
          createInvitation: async () => {
            await client.query(dependencies.emailLockSql, [
              input.tenantExternalKey,
              input.requestBody.email
            ]);

        const tenantResult = await client.query(dependencies.tenantProfileSql, [tenantUuid]);

        if (!tenantResult.rows[0]) {
          throw dependencies.createAuthorizationError(503, "tenant_profile_authority_missing");
        }

        const tenantProfile = dependencies.tenantProfileFromRow(
          tenantResult.rows[0],
          input.tenantExternalKey
        );

        dependencies.assertInvitationEmailDomain({
          email: input.requestBody.email,
          tenantProfile
        });

        const requestedOrganizationUnitId =
          input.requestBody.organizationUnitId ?? authority.organizationUnitId;
        const organizationUnitResult = await client.query(dependencies.invitationOrganizationUnitForUpdateSql, [
          tenantUuid,
          requestedOrganizationUnitId ?? null
        ]);
        const organizationUnit = dependencies.assertInvitationOrganizationUnitAllowed({
          organizationUnit: dependencies.invitationOrganizationUnitFromRow(organizationUnitResult.rows[0]),
          requestedOrganizationUnitId
        });
        const existingInvitationResult = await client.query(enterpriseInvitationExistingPendingForUpdateSql, [
          tenantUuid,
          input.requestBody.email
        ]);
        const existingPendingInvitation = existingInvitationResult.rows[0]
          ? workerEnterpriseInvitationFromRow({
              row: existingInvitationResult.rows[0],
              tenantExternalKey: input.tenantExternalKey
            })
          : undefined;
        const existingStaffResult = await client.query(dependencies.existingStaffForUpdateSql, [
          tenantUuid,
          input.requestBody.email
        ]);
        const existingStaff = dependencies.existingStaffFromRow(existingStaffResult.rows[0]);

        assertWorkerInvitationCreationAllowed({
          existingPendingInvitation,
          existingStaff
        });

        const planUsageResult = await client.query(dependencies.planUsageSql, [tenantUuid]);

        if (!planUsageResult.rows[0]) {
          throw dependencies.createAuthorizationError(503, "plan_usage_authority_missing");
        }

        const planUsage = await dependencies.planUsageFromRow(
          dependencies.operationalRecordRowFromQueryRow(
            planUsageResult.rows[0],
            "plan_usage_snapshot"
          ),
          input.tenantExternalKey
        );
        const additionalSeats = invitationAdditionalSeatCount(existingStaff);

        dependencies.assertInvitationSeatCapacity({
          additionalSeats,
          organizationUnitId: organizationUnit?.externalKey,
          planUsage
        });

        const nowIso = input.now.toISOString();
        const invitationId = generatedWorkerInvitationExternalKey(input.now);
        const staffExternalKey = existingStaff?.externalKey ??
          dependencies.generatedInvitedTeacherExternalKey(input.now);
        const staffUserUuid = existingStaff?.userUuid ??
          await dependencies.tenantExternalKeyToUuid("enterprise_user", staffExternalKey);
        const invitationUuid = await dependencies.tenantExternalKeyToUuid("enterprise_invitation", invitationId);
        const expiresAt = new Date(
          input.now.getTime() + input.requestBody.expiresInDays * 24 * 60 * 60 * 1000
        ).toISOString();
        const invitationCode = generatedWorkerInvitationCode();
        const tokenPreview = await invitationAcceptanceCodeDigest(invitationCode);
        const invitedTeacherName =
          input.requestBody.name ?? existingStaff?.name ?? input.requestBody.email.split("@")[0] ?? "Invited teacher";
        const staffMetadata = {
          invitationId,
          lastActiveAt: nowIso,
          resourcesCreated: typeof existingStaff?.metadata.resourcesCreated === "number"
            ? existingStaff.metadata.resourcesCreated
            : 0,
          source: "worker.invitation"
        };
        const invitationMetadataPayload = {
          invitedByExternalKey: authority.userExternalKey,
          invitedByName: authority.userName,
          invitedTeacherId: staffExternalKey,
          legacyId: invitationId,
          tokenPreviewSource: "generated"
        };

        const staffResult = await client.query(enterpriseInvitationUserUpsertSql, [
          staffUserUuid,
          tenantUuid,
          organizationUnit?.uuid ?? null,
          staffExternalKey,
          input.requestBody.email,
          invitedTeacherName,
          staffMetadata,
          nowIso
        ]);

        assertWorkerInvitationStaffPersisted({
          email: input.requestBody.email,
          row: staffResult.rows[0],
          staffExternalKey
        });

        await client.query(dependencies.userRolesDeleteSql, [
          tenantUuid,
          staffUserUuid
        ]);
        const insertRolesResult = await client.query(dependencies.userRolesInsertSql, [
          tenantUuid,
          staffUserUuid,
          authority.userUuid === staffUserUuid ? null : authority.userUuid,
          nowIso,
          input.requestBody.roles
        ]);
        const persistedRoles = insertRolesResult.rows.map(dependencies.userRoleFromRow);

        if (
          persistedRoles.length !== input.requestBody.roles.length ||
          persistedRoles.some((role, index) => role !== input.requestBody.roles[index])
        ) {
          throw dependencies.createAuthorizationError(409, "invitation_staff_roles_not_persisted");
        }

        const invitationResult = await client.query(enterpriseInvitationCreateSql, [
          invitationUuid,
          tenantUuid,
          organizationUnit?.uuid ?? null,
          authority.userUuid,
          invitationId,
          input.requestBody.email,
          input.requestBody.name ?? null,
          JSON.stringify(input.requestBody.roles),
          tokenPreview,
          expiresAt,
          invitationMetadataPayload,
          nowIso
        ]);
        const createdInvitation = invitationResult.rows[0]
          ? workerEnterpriseInvitationFromRow({
              row: invitationResult.rows[0],
              tenantExternalKey: input.tenantExternalKey
            })
          : undefined;
        const persistedInvitation = assertWorkerInvitationPersisted({
          email: input.requestBody.email,
          expiresAt,
          invitation: createdInvitation,
          invitationId,
          roles: input.requestBody.roles
        });

        await dependencies.appendAuditLogEntry({
          action: "invitation.created",
          authority,
          client,
          createdAt: input.now,
          entityId: persistedInvitation.id,
          entityType: "invitation",
          metadata: invitationCreatedAuditMetadata(persistedInvitation),
          request: input.request,
          requestId: input.requestId,
          tenantExternalKey: input.tenantExternalKey,
          tenantUuid
        });

            return {
              acceptanceCode: invitationCode,
              invitation: persistedInvitation
            };
          },
          encryptionKey: input.recoveryEncryptionKey,
          now: input.now,
          request: input.request,
          requestBody: input.requestBody,
          tenantExternalKey: input.tenantExternalKey,
          tenantUuid,
          workerEnterpriseRequestHash: dependencies.workerEnterpriseRequestHash,
          workerIdempotencyKeyFromRequest: dependencies.workerIdempotencyKeyFromRequest
        });
      }
    });
  }

  async function acceptEnterpriseInvitationInPostgres(input: {
    audience: string;
    config: Config;
    connectionString: string;
    createPostgresClient(connectionString: string): PostgresClientLike;
    now: Date;
    recoveryEncryptionKey?: string;
    request: Request;
    requestBody: WorkerAcceptEnterpriseInvitationInput;
    requestId: string;
    tenantExternalKey: string;
  }): Promise<{
    invitation: WorkerEnterpriseInvitation;
    session: EnterpriseSession;
    sessionToken: string;
  }> {
    const tenantUuid = await dependencies.tenantExternalKeyToUuid(
      "enterprise_tenant",
      input.tenantExternalKey
    );

    return withWorkerPostgresTransaction({
      serviceName: dependencies.serviceName,
      clientEndError: "invitation_accept_write_model_client_end_failed",
      connectionString: input.connectionString,
      createPostgresClient: input.createPostgresClient,
      rollbackError: "invitation_accept_write_model_rollback_failed",
      run: async (client) => {
        await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenantUuid]);
        await dependencies.enforceRateLimit({
          client,
          config: input.config,
          now: input.now,
          operation: "invitation-accept",
          request: input.request,
          tenantExternalKey: input.tenantExternalKey
        });

        const idempotency = await runWorkerInvitationAcceptIdempotency({
          acceptInvitation: async () => {
        const existingResult = await client.query(enterpriseInvitationForAcceptForUpdateSql, [
          tenantUuid,
          input.requestBody.invitationId
        ]);
        const existingInvitation = existingResult.rows[0]
          ? workerEnterpriseInvitationFromRow({
              row: existingResult.rows[0],
              tenantExternalKey: input.tenantExternalKey
            })
          : undefined;

        if (!existingInvitation) {
          throw dependencies.createAuthorizationError(404, "invitation_not_found");
        }

        if (existingInvitation.status !== "pending") {
          throw dependencies.createAuthorizationError(409, "invitation_not_pending");
        }

        const expiresAtMs = dependencies.timestampMs(existingInvitation.expiresAt);
        const createdAtMs = dependencies.timestampMs(existingInvitation.createdAt);

        if (
          createdAtMs === undefined ||
          expiresAtMs === undefined ||
          createdAtMs > input.now.getTime() + 300_000
        ) {
          throw dependencies.createAuthorizationError(409, "invitation_temporal_integrity_violation");
        }

        if (expiresAtMs <= input.now.getTime()) {
          const expiredMetadata = {
            expiredVia: "cloudflare-worker"
          };

          await client.query(enterpriseInvitationExpireSql, [
            tenantUuid,
            input.requestBody.invitationId,
            expiredMetadata,
            input.now.toISOString()
          ]);
          throw new WorkerPostgresCommittedTransactionError(
            dependencies.createAuthorizationError(409, "invitation_expired")
          );
        }

        await assertInvitationAcceptanceCode({
          client,
          config: input.config,
          invitationId: input.requestBody.invitationId,
          now: input.now,
          providedCode: input.requestBody.acceptanceCode,
          request: input.request,
          storedDigest: existingInvitation.tokenPreview,
          tenantExternalKey: input.tenantExternalKey
        });

        await client.query(dependencies.emailLockSql, [
          input.tenantExternalKey,
          existingInvitation.email.toLowerCase()
        ]);

        const tenantResult = await client.query(dependencies.tenantProfileSql, [tenantUuid]);
        const tenantProfile = dependencies.tenantProfileFromRow(
          tenantResult.rows[0],
          input.tenantExternalKey
        );

        dependencies.assertInvitationEmailDomain({
          email: existingInvitation.email,
          tenantProfile
        });

        if (
          tenantProfile.ssoEnforcedForStaff &&
          tenantProfile.ssoStatus !== "connected" &&
          !existingInvitation.roles.includes("owner")
        ) {
          throw dependencies.createAuthorizationError(409, "staff_sso_enforced_not_connected");
        }

        const existingStaffResult = await client.query(dependencies.existingStaffForUpdateSql, [
          tenantUuid,
          existingInvitation.email.toLowerCase()
        ]);
        const existingStaff = dependencies.existingStaffFromRow(existingStaffResult.rows[0]);
        const requestedOrganizationUnitId =
          existingInvitation.organizationUnitId ?? existingStaff?.organizationUnitId;
        const organizationUnit = requestedOrganizationUnitId
          ? dependencies.assertInvitationOrganizationUnitAllowed({
              organizationUnit: dependencies.invitationOrganizationUnitFromRow(
                (await client.query(dependencies.invitationOrganizationUnitForUpdateSql, [
                  tenantUuid,
                  requestedOrganizationUnitId
                ])).rows[0]
              ),
              requestedOrganizationUnitId
            })
          : undefined;
        const nowIso = input.now.toISOString();
        const staffExternalKey = existingStaff?.externalKey ??
          dependencies.generatedInvitedTeacherExternalKey(input.now);
        const staffUserUuid = existingStaff?.userUuid ??
          await dependencies.tenantExternalKeyToUuid("enterprise_user", staffExternalKey);
        const acceptedTeacherName =
          existingInvitation.name ?? existingStaff?.name ?? existingInvitation.email.split("@")[0] ?? "Teacher";
        const staffMetadata = {
          invitationId: existingInvitation.id,
          lastActiveAt: nowIso,
          resourcesCreated: typeof existingStaff?.metadata.resourcesCreated === "number"
            ? existingStaff.metadata.resourcesCreated
            : 0,
          source: "worker.invitation_acceptance"
        };

        const staffResult = await client.query(enterpriseInvitationAcceptUserUpsertSql, [
          staffUserUuid,
          tenantUuid,
          organizationUnit?.uuid ?? null,
          staffExternalKey,
          existingInvitation.email.toLowerCase(),
          acceptedTeacherName,
          staffMetadata,
          nowIso
        ]);
        const acceptedStaff = assertWorkerInvitationAcceptedStaffPersisted({
          email: existingInvitation.email.toLowerCase(),
          errorFactory: invitationAcceptPersistenceError,
          staff: dependencies.existingStaffFromRow(staffResult.rows[0]),
          staffExternalKey
        });

        await client.query(dependencies.userRolesDeleteSql, [
          tenantUuid,
          staffUserUuid
        ]);
        const insertRolesResult = await client.query(dependencies.userRolesInsertSql, [
          tenantUuid,
          staffUserUuid,
          null,
          nowIso,
          existingInvitation.roles
        ]);
        const persistedRoles = insertRolesResult.rows.map(dependencies.userRoleFromRow);

        if (
          persistedRoles.length !== existingInvitation.roles.length ||
          persistedRoles.some((role, index) => role !== existingInvitation.roles[index])
        ) {
          throw dependencies.createAuthorizationError(409, "invitation_accept_roles_not_persisted");
        }

        const sessionId = `session_${input.now.getTime()}_${crypto.randomUUID().replace(/-/g, "").slice(0, 8)}`;
        const sessionUuid = await dependencies.tenantExternalKeyToUuid("enterprise_session", sessionId);
        const expiresAt = new Date(input.now.getTime() + 24 * 60 * 60 * 1000).toISOString();
        const reauthRequiredAt = new Date(input.now.getTime() + 12 * 60 * 60 * 1000).toISOString();
        const deviceTrustLevel = enterpriseDeviceTrustLevelFromDeviceName(
          input.requestBody.deviceName
        ) as EnterpriseDeviceTrustLevel;
        const issuedSession = await issueWorkerDatabaseSessionProof({
          audience: input.audience,
          createdAt: nowIso,
          expiresAt,
          sessionId,
          tenantId: input.tenantExternalKey,
          userId: staffExternalKey
        });
        const sessionMetadata = {
          deviceTrustLevel,
          invitationId: existingInvitation.id,
          legacyId: sessionId,
          reauthRequiredAt,
          roles: persistedRoles,
          sessionTokenHashSource: "issued_session_token",
          source: "worker.invitation_acceptance",
          userEmail: acceptedStaff.email,
          userName: acceptedStaff.name
        };

        const sessionResult = await client.query(enterpriseInvitationAcceptSessionInsertSql, [
          sessionUuid,
          tenantUuid,
          staffUserUuid,
          sessionId,
          input.requestBody.deviceName,
          dependencies.requestIpAddressForSession(input.request) ?? "0.0.0.0",
          dependencies.requestUserAgentForAudit(input.request),
          nowIso,
          expiresAt,
          issuedSession.sessionTokenHash,
          sessionMetadata,
          input.tenantExternalKey
        ]);
        const session = assertWorkerInvitationSessionPersisted({
          errorFactory: invitationAcceptPersistenceError,
          session: sessionResult.rows[0]
            ? dependencies.enterpriseSessionFromRow(sessionResult.rows[0], input.tenantExternalKey)
            : undefined,
          sessionId,
          userId: staffExternalKey
        });
        const invitationMetadataPayload = {
          acceptedByExternalKey: staffExternalKey,
          acceptedByName: acceptedStaff.name,
          acceptedVia: "cloudflare-worker"
        };

        const acceptResult = await client.query(enterpriseInvitationAcceptSql, [
          tenantUuid,
          existingInvitation.id,
          staffUserUuid,
          nowIso,
          invitationMetadataPayload
        ]);
        const acceptedInvitation = acceptResult.rows[0]
          ? workerEnterpriseInvitationFromRow({
              row: acceptResult.rows[0],
              tenantExternalKey: input.tenantExternalKey
            })
          : undefined;
        const persistedInvitation = assertWorkerInvitationAcceptedPersisted({
          acceptedAt: nowIso,
          acceptedByUserId: staffExternalKey,
          errorFactory: invitationAcceptPersistenceError,
          invitation: acceptedInvitation,
          invitationId: existingInvitation.id
        });
        const authority: WorkerAuditAuthority = {
          ...(organizationUnit?.externalKey ? { organizationUnitId: organizationUnit.externalKey } : {}),
          expiresAt: session.expiresAt,
          externalKey: session.id,
          roles: persistedRoles,
          userExternalKey: staffExternalKey,
          userName: acceptedStaff.name,
          userUuid: staffUserUuid
        };

        await dependencies.appendAuditLogEntry({
          action: "session.created",
          authority,
          client,
          createdAt: input.now,
          entityId: session.id,
          entityType: "session",
          metadata: invitationSessionCreatedAuditMetadata({
            deviceName: session.deviceName,
            teacherId: acceptedStaff.externalKey
          }),
          request: input.request,
          requestId: input.requestId,
          tenantExternalKey: input.tenantExternalKey,
          tenantUuid
        });
        await dependencies.appendAuditLogEntry({
          action: "invitation.accepted",
          authority,
          client,
          createdAt: input.now,
          entityId: persistedInvitation.id,
          entityType: "invitation",
          metadata: invitationAcceptedAuditMetadata({
            invitation: existingInvitation,
            teacherId: acceptedStaff.externalKey
          }),
          request: input.request,
          requestId: input.requestId,
          tenantExternalKey: input.tenantExternalKey,
          tenantUuid
        });

        assertEnterpriseSessionCredentialDelivery(
          {
            session,
            sessionToken: issuedSession.sessionToken
          },
          input.now
        );

        return {
          invitation: persistedInvitation,
          session,
          sessionToken: issuedSession.sessionToken
        };
          },
          claimWorkerIdempotencyKey: dependencies.claimWorkerIdempotencyKey,
          client,
          completeWorkerIdempotencyKey: dependencies.completeWorkerIdempotencyKey,
          createAuthorizationError: (status, code) =>
            dependencies.createAuthorizationError(status, code),
          encryptionKey: input.recoveryEncryptionKey,
          failWorkerIdempotencyKey: dependencies.failWorkerIdempotencyKey,
          request: input.request,
          requestBody: input.requestBody,
          tenantExternalKey: input.tenantExternalKey,
          tenantUuid,
          validateRecoveredSessionCredential: ({
            invitationId,
            sessionId,
            sessionToken
          }) => validateAcceptedInvitationSessionCredential({
            client,
            invitationId,
            sessionId,
            sessionToken,
            tenantExternalKey: input.tenantExternalKey,
            tenantUuid
          }),
          workerEnterpriseRequestHash: dependencies.workerEnterpriseRequestHash,
          workerIdempotencyKeyFromRequest: dependencies.workerIdempotencyKeyFromRequest
        });

        return idempotency.accepted;
      }
    });
  }

  async function revokeEnterpriseInvitationInPostgres(input: {
    audience: string;
    config: Config;
    connectionString: string;
    createPostgresClient(connectionString: string): PostgresClientLike;
    invitationId: string;
    now: Date;
    request: Request;
    requestId: string;
    tenantExternalKey: string;
  }): Promise<WorkerEnterpriseInvitation> {
    const sessionProof = dependencies.requiredSessionProof(input.request);
    const tenantUuid = await dependencies.tenantExternalKeyToUuid(
      "enterprise_tenant",
      input.tenantExternalKey
    );

    return withWorkerPostgresTransaction({
      serviceName: dependencies.serviceName,
      clientEndError: "invitation_revoke_write_model_client_end_failed",
      connectionString: input.connectionString,
      createPostgresClient: input.createPostgresClient,
      rollbackError: "invitation_revoke_write_model_rollback_failed",
      run: async (client) => {
        await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenantUuid]);
        const authority = await dependencies.authorizeWorkerSessionForRoute({
          audience: input.audience,
          client,
          config: input.config,
          now: input.now,
          permission: "security.manage",
          request: input.request,
          sessionProof,
          tenantExternalKey: input.tenantExternalKey,
          tenantUuid
        });

        const existingResult = await client.query(enterpriseInvitationForRevokeForUpdateSql, [
          tenantUuid,
          input.invitationId
        ]);
        const existingInvitation = existingResult.rows[0]
          ? workerEnterpriseInvitationFromRow({
              row: existingResult.rows[0],
              tenantExternalKey: input.tenantExternalKey
            })
          : undefined;

        if (!existingInvitation) {
          throw dependencies.createAuthorizationError(404, "invitation_not_found");
        }

        assertInvitationRevocable({
          invitation: existingInvitation,
          now: input.now
        });

        const revokedAt = input.now.toISOString();
        const metadataPatch = {
          revokedByExternalKey: authority.userExternalKey,
          revokedByName: authority.userName,
          revokedVia: "cloudflare-worker"
        };

        const updateResult = await client.query(enterpriseInvitationRevokeSql, [
          tenantUuid,
          input.invitationId,
          revokedAt,
          metadataPatch
        ]);
        const revokedInvitation = updateResult.rows[0]
          ? workerEnterpriseInvitationFromRow({
              row: updateResult.rows[0],
              tenantExternalKey: input.tenantExternalKey
            })
          : undefined;
        const persistedInvitation = assertInvitationRevokePersisted({
          invitation: revokedInvitation,
          invitationId: input.invitationId,
          revokedAt,
          revokedByName: authority.userName
        });

        await dependencies.appendAuditLogEntry({
          action: "invitation.revoked",
          authority,
          client,
          createdAt: input.now,
          entityId: persistedInvitation.id,
          entityType: "invitation",
          metadata: invitationRevokedAuditMetadata(existingInvitation),
          request: input.request,
          requestId: input.requestId,
          tenantExternalKey: input.tenantExternalKey,
          tenantUuid
        });

        return persistedInvitation;
      }
    });
  }

  return {
    acceptEnterpriseInvitationInPostgres,
    createEnterpriseInvitationInPostgres,
    revokeEnterpriseInvitationInPostgres
  };
}
