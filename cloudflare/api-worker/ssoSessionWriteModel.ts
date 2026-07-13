import type { QueryResultRow } from "pg";
import { enterpriseDeviceTrustLevelFromDeviceName } from "../../src/features/enterprise/enterpriseSessionSecurityPolicy";
import type { PostgresClientLike } from "./postgresTransaction";
import {
  WorkerPostgresCommittedTransactionError,
  withWorkerPostgresTransaction
} from "./postgresTransaction";
import { issueWorkerDatabaseSessionProof } from "./sessionPrimitives";

/**
 * `WorkerCreateSsoSessionInput`, `WorkerSsoClaimsEvaluation`,
 * `EnterpriseRole`, `EnterpriseDeviceTrustLevel`, `EnterpriseSession`,
 * `WorkerInvitationExistingStaff`, and `WorkerAuditAuthority` are shared
 * with dozens of other still-inline monolith read routes and flows and
 * stay in the entrypoint; this module defines its own
 * structurally-compatible local copies instead of importing the
 * monolith's, per the "shared types stay, new module gets a compatible
 * local copy" rule (established in Slice S2).
 */
export type WorkerSsoClaimValue = string | string[] | boolean | number;

export type WorkerCreateSsoSessionInput = {
  claims: Record<string, WorkerSsoClaimValue>;
  deviceName: string;
  email: string;
  name?: string;
};

export type EnterpriseRole =
  | "owner"
  | "school_admin"
  | "curriculum_lead"
  | "teacher"
  | "student"
  | "reviewer";

export type WorkerSsoClaimsEvaluation = {
  allowed: boolean;
  assignedRoles: EnterpriseRole[];
  blockReason?: string;
  email: string;
  matchedMappingIds: string[];
  normalizedClaims: Record<string, never>;
  organizationUnitId?: string;
  organizationUnitName?: string;
  tenantId: string;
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

export type SsoSessionOrganizationUnit = {
  id: string;
  name: string;
  uuid: string;
};

/**
 * `TenantProfile` only needs `ssoStatus` for this module's own branching;
 * the rest of the procurement tenant profile shape is opaque and stays
 * behind the injected `tenantProfileFromRow`/`assertInvitationEmailDomain`
 * pair.
 */
export type SsoSessionTenantProfile = {
  ssoStatus: string;
};

const ssoSessionTenantProfileForUpdateSql = `
/* sso_session_tenant_profile_for_update */
SELECT external_key, name, settings
FROM enterprise_tenants
WHERE id = $1
  AND external_key = $2
  AND deleted_at IS NULL
FOR UPDATE
`;
const enterpriseSsoSessionUserUpsertSql = `
/* enterprise_sso_session_user_upsert */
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
const enterpriseSsoSessionInsertSql = `
/* enterprise_sso_session_insert */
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

function ssoSessionCreatedAuditMetadata(input: {
  deviceName: string;
  evaluation: WorkerSsoClaimsEvaluation;
  jitProvisioned: boolean;
  userId: string;
}): Record<string, string | number | boolean> {
  return {
    assignedRoles: input.evaluation.assignedRoles.join(","),
    deviceName: input.deviceName,
    jitProvisioned: input.jitProvisioned,
    matchedMappingCount: input.evaluation.matchedMappingIds.length,
    source: "sso",
    userId: input.userId
  };
}

function ssoSessionBlockedAuditMetadata(input: {
  evaluation: WorkerSsoClaimsEvaluation;
  reason: string;
}): Record<string, string | number | boolean | null> {
  return {
    assignedRoles: input.evaluation.assignedRoles.join(","),
    matchedMappingCount: input.evaluation.matchedMappingIds.length,
    reason: input.reason,
    source: "sso"
  };
}

function generatedWorkerSsoTeacherExternalKey(now: Date): string {
  return `teacher_sso_${now.getTime()}_${crypto.randomUUID().replace(/-/g, "").slice(0, 8)}`;
}

/**
 * Every dependency below is shared with dozens of other still-inline
 * monolith read routes and flows, so it follows the same
 * shared-dependency-injection pattern used by every prior write-model
 * slice. `policy`, `mappings`, the plan-usage operational record row, and
 * the resolved plan usage snapshot are never read by this module's own
 * logic (they only flow from one injected function into another), so
 * they are typed as `unknown` rather than duplicating their large
 * monolith-local shapes.
 */
export type SsoSessionWriteModelDependencies = {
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
    tenantProfile: SsoSessionTenantProfile;
  }): void;
  assertInvitationSeatCapacity(input: {
    additionalSeats: number;
    organizationUnitId?: string;
    planUsage: unknown;
  }): void;
  buildSsoClaimsEvaluation(input: {
    mappings: unknown;
    policy: unknown;
    requestBody: { claims: Record<string, WorkerSsoClaimValue>; email: string };
    tenantExternalKey: string;
  }): WorkerSsoClaimsEvaluation;
  claimsEvaluatedAuditMetadata(
    evaluation: WorkerSsoClaimsEvaluation
  ): Record<string, string | number | boolean | null>;
  createAuthorizationError(status: 403 | 404 | 409 | 429 | 503, code: string): Error;
  emailLockSql: string;
  enterpriseSessionFromRow(row: QueryResultRow, tenantExternalKey: string): EnterpriseSession;
  existingStaffForUpdateSql: string;
  existingStaffFromRow(row: QueryResultRow | undefined): WorkerInvitationExistingStaff | undefined;
  enforceRateLimit(input: {
    client: PostgresClientLike;
    config: {
      workerAppRateLimitMax: number;
      workerAppRateLimitStore: "disabled" | "postgres";
      workerAppRateLimitWindowMs: number;
    };
    now: Date;
    operation: "sso-bootstrap";
    request: Request;
    tenantExternalKey: string;
  }): Promise<void>;
  normalizeStaffRoles(roles: EnterpriseRole[], allowOwner: boolean): EnterpriseRole[];
  operationalRecordRowFromQueryRow(row: QueryResultRow, fallbackRecordType: string): unknown;
  planUsageFromRow(row: unknown, tenantExternalKey: string): Promise<unknown>;
  planUsageSql: string;
  readSsoClaimMappingsForEvaluation(input: {
    client: PostgresClientLike;
    tenantExternalKey: string;
    tenantUuid: string;
  }): Promise<unknown>;
  requestIpAddressForSession(request: Request): string | null;
  requestUserAgentForAudit(request: Request): string | null;
  resolveSsoClaimMappingOrganizationUnit(input: {
    client: PostgresClientLike;
    organizationUnitId?: string;
    tenantUuid: string;
  }): Promise<SsoSessionOrganizationUnit | undefined>;
  securityPolicyFromRow(row: QueryResultRow | undefined): unknown;
  serviceName: string;
  tenantExternalKeyToUuid(scope: string, externalKey: string | undefined): Promise<string>;
  tenantProfileFromRow(
    row: QueryResultRow | undefined,
    tenantExternalKey: string
  ): SsoSessionTenantProfile;
  userRoleFromRow(row: QueryResultRow): EnterpriseRole;
  userRolesDeleteSql: string;
  userRolesInsertSql: string;
};

export function createSsoSessionWriteModel(
  dependencies: SsoSessionWriteModelDependencies
): {
  createEnterpriseSsoSessionInPostgres(input: {
    audience: string;
    connectionString: string;
    createPostgresClient(connectionString: string): PostgresClientLike;
    now: Date;
    rateLimitConfig: {
      workerAppRateLimitMax: number;
      workerAppRateLimitStore: "disabled" | "postgres";
      workerAppRateLimitWindowMs: number;
    };
    request: Request;
    requestBody: WorkerCreateSsoSessionInput;
    requestId: string;
    tenantExternalKey: string;
  }): Promise<{
    session: EnterpriseSession;
    sessionToken: string;
    ssoEvaluation: WorkerSsoClaimsEvaluation;
  }>;
} {
  async function createEnterpriseSsoSessionInPostgres(input: {
    audience: string;
    connectionString: string;
    createPostgresClient(connectionString: string): PostgresClientLike;
    now: Date;
    rateLimitConfig: {
      workerAppRateLimitMax: number;
      workerAppRateLimitStore: "disabled" | "postgres";
      workerAppRateLimitWindowMs: number;
    };
    request: Request;
    requestBody: WorkerCreateSsoSessionInput;
    requestId: string;
    tenantExternalKey: string;
  }): Promise<{
    session: EnterpriseSession;
    sessionToken: string;
    ssoEvaluation: WorkerSsoClaimsEvaluation;
  }> {
    const tenantUuid = await dependencies.tenantExternalKeyToUuid(
      "enterprise_tenant",
      input.tenantExternalKey
    );

    return withWorkerPostgresTransaction({
      serviceName: dependencies.serviceName,
      clientEndError: "sso_session_write_model_client_end_failed",
      connectionString: input.connectionString,
      createPostgresClient: input.createPostgresClient,
      rollbackError: "sso_session_write_model_rollback_failed",
      run: async (client) => {
        await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenantUuid]);
        await dependencies.enforceRateLimit({
          client,
          config: input.rateLimitConfig,
          now: input.now,
          operation: "sso-bootstrap",
          request: input.request,
          tenantExternalKey: input.tenantExternalKey
        });

        await client.query(dependencies.emailLockSql, [
          input.tenantExternalKey,
          input.requestBody.email.toLowerCase()
        ]);

        const tenantResult = await client.query(ssoSessionTenantProfileForUpdateSql, [
          tenantUuid,
          input.tenantExternalKey
        ]);

        if (!tenantResult.rows[0]) {
          throw dependencies.createAuthorizationError(404, "tenant_not_found");
        }

        const tenantProfile = dependencies.tenantProfileFromRow(
          tenantResult.rows[0],
          input.tenantExternalKey
        );

        if (tenantProfile.ssoStatus !== "connected") {
          const blockedEvaluation: WorkerSsoClaimsEvaluation = {
            allowed: false,
            assignedRoles: [],
            blockReason: "SSO provider is not connected.",
            email: input.requestBody.email,
            matchedMappingIds: [],
            normalizedClaims: {},
            tenantId: input.tenantExternalKey
          };

          await dependencies.appendAuditLogEntry({
            action: "session.blocked",
            authority: {
              roles: [],
              userExternalKey: input.requestBody.email,
              userName: input.requestBody.name ?? input.requestBody.email
            },
            client,
            createdAt: input.now,
            entityId: input.requestBody.email,
            entityType: "session",
            metadata: ssoSessionBlockedAuditMetadata({
              evaluation: blockedEvaluation,
              reason: blockedEvaluation.blockReason ?? "SSO provider is not connected."
            }),
            request: input.request,
            requestId: input.requestId,
            tenantExternalKey: input.tenantExternalKey,
            tenantUuid
          });
          throw new WorkerPostgresCommittedTransactionError(
            dependencies.createAuthorizationError(409, "sso_provider_not_connected")
          );
        }

        dependencies.assertInvitationEmailDomain({
          email: input.requestBody.email,
          tenantProfile
        });

        const mappings = await dependencies.readSsoClaimMappingsForEvaluation({
          client,
          tenantExternalKey: input.tenantExternalKey,
          tenantUuid
        });
        const policy = dependencies.securityPolicyFromRow(tenantResult.rows[0]);
        const evaluation = dependencies.buildSsoClaimsEvaluation({
          mappings,
          policy,
          requestBody: {
            claims: input.requestBody.claims,
            email: input.requestBody.email
          },
          tenantExternalKey: input.tenantExternalKey
        });

        if (!evaluation.allowed || !evaluation.assignedRoles.length) {
          const reason = evaluation.blockReason ?? "SSO claim mapping did not assign a staff role.";

          await dependencies.appendAuditLogEntry({
            action: "session.blocked",
            authority: {
              roles: evaluation.assignedRoles,
              userExternalKey: input.requestBody.email,
              userName: input.requestBody.name ?? input.requestBody.email
            },
            client,
            createdAt: input.now,
            entityId: evaluation.matchedMappingIds[0] ?? input.requestBody.email,
            entityType: "session",
            metadata: ssoSessionBlockedAuditMetadata({
              evaluation,
              reason
            }),
            request: input.request,
            requestId: input.requestId,
            tenantExternalKey: input.tenantExternalKey,
            tenantUuid
          });
          throw new WorkerPostgresCommittedTransactionError(
            dependencies.createAuthorizationError(403, "sso_claim_mapping_denied")
          );
        }

        const existingStaffResult = await client.query(dependencies.existingStaffForUpdateSql, [
          tenantUuid,
          input.requestBody.email.toLowerCase()
        ]);
        const existingStaff = dependencies.existingStaffFromRow(existingStaffResult.rows[0]);

        if (existingStaff?.status === "deprovisioned") {
          await dependencies.appendAuditLogEntry({
            action: "session.blocked",
            authority: {
              roles: existingStaff.roles,
              userExternalKey: existingStaff.externalKey,
              userName: existingStaff.name
            },
            client,
            createdAt: input.now,
            entityId: existingStaff.externalKey,
            entityType: "session",
            metadata: ssoSessionBlockedAuditMetadata({
              evaluation,
              reason: "Deprovisioned staff cannot create an SSO session."
            }),
            request: input.request,
            requestId: input.requestId,
            tenantExternalKey: input.tenantExternalKey,
            tenantUuid
          });
          throw new WorkerPostgresCommittedTransactionError(
            dependencies.createAuthorizationError(409, "sso_staff_deprovisioned")
          );
        }

        const requestedOrganizationUnitId = evaluation.organizationUnitId ??
          existingStaff?.organizationUnitId;
        const organizationUnit = requestedOrganizationUnitId
          ? await dependencies.resolveSsoClaimMappingOrganizationUnit({
              client,
              organizationUnitId: requestedOrganizationUnitId,
              tenantUuid
            })
          : undefined;
        const normalizedRoles = dependencies.normalizeStaffRoles(evaluation.assignedRoles, false);
        const rolesToPersist = existingStaff?.roles.includes("owner")
          ? Array.from(new Set([...existingStaff.roles, ...normalizedRoles]))
          : normalizedRoles;
        const additionalSeats = existingStaff &&
          ["active", "invited", "suspended"].includes(existingStaff.status)
          ? 0
          : 1;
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

        dependencies.assertInvitationSeatCapacity({
          additionalSeats,
          organizationUnitId: organizationUnit?.id,
          planUsage
        });

        const nowIso = input.now.toISOString();
        const staffExternalKey = existingStaff?.externalKey ??
          generatedWorkerSsoTeacherExternalKey(input.now);
        const staffUserUuid = existingStaff?.userUuid ??
          await dependencies.tenantExternalKeyToUuid("enterprise_user", staffExternalKey);
        const staffName = input.requestBody.name ??
          existingStaff?.name ??
          input.requestBody.email.split("@")[0] ??
          "Staff user";
        const staffMetadata = {
          lastActiveAt: nowIso,
          matchedSsoMappingCount: evaluation.matchedMappingIds.length,
          resourcesCreated: typeof existingStaff?.metadata.resourcesCreated === "number"
            ? existingStaff.metadata.resourcesCreated
            : 0,
          source: "worker.sso_session"
        };

        const staffResult = await client.query(enterpriseSsoSessionUserUpsertSql, [
          staffUserUuid,
          tenantUuid,
          organizationUnit?.uuid ?? null,
          staffExternalKey,
          input.requestBody.email.toLowerCase(),
          staffName,
          staffMetadata,
          nowIso
        ]);
        const staffRow = dependencies.existingStaffFromRow(staffResult.rows[0]);

        if (
          !staffRow ||
          staffRow.externalKey !== staffExternalKey ||
          staffRow.email.toLowerCase() !== input.requestBody.email.toLowerCase() ||
          staffRow.status !== "active"
        ) {
          throw dependencies.createAuthorizationError(409, "sso_session_staff_not_persisted");
        }

        const staff = staffRow;

        await client.query(dependencies.userRolesDeleteSql, [
          tenantUuid,
          staffUserUuid
        ]);
        const insertedRolesResult = await client.query(dependencies.userRolesInsertSql, [
          tenantUuid,
          staffUserUuid,
          null,
          nowIso,
          rolesToPersist
        ]);
        const persistedRoles = insertedRolesResult.rows.map(dependencies.userRoleFromRow);

        if (
          persistedRoles.length !== rolesToPersist.length ||
          persistedRoles.some((role, index) => role !== rolesToPersist[index])
        ) {
          throw dependencies.createAuthorizationError(409, "sso_session_roles_not_persisted");
        }

        const sessionId = `session_sso_${input.now.getTime()}_${crypto.randomUUID().replace(/-/g, "").slice(0, 8)}`;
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
          legacyId: sessionId,
          reauthRequiredAt,
          roles: persistedRoles,
          sessionTokenHashSource: "issued_session_token",
          source: "worker.sso_session",
          userEmail: staff.email,
          userName: staff.name
        };

        const sessionResult = await client.query(enterpriseSsoSessionInsertSql, [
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

        if (!sessionResult.rows[0]) {
          throw dependencies.createAuthorizationError(409, "sso_session_not_persisted");
        }

        const session = dependencies.enterpriseSessionFromRow(
          sessionResult.rows[0],
          input.tenantExternalKey
        );

        if (
          session.id !== sessionId ||
          session.userId !== staffExternalKey ||
          session.status !== "active"
        ) {
          throw dependencies.createAuthorizationError(409, "sso_session_not_persisted");
        }

        const authority: WorkerAuditAuthority = {
          ...(organizationUnit?.id ? { organizationUnitId: organizationUnit.id } : {}),
          ...(organizationUnit?.name ? { organizationUnitName: organizationUnit.name } : {}),
          expiresAt: session.expiresAt,
          externalKey: session.id,
          roles: persistedRoles,
          userExternalKey: staffExternalKey,
          userName: staff.name,
          userUuid: staffUserUuid
        };

        await dependencies.appendAuditLogEntry({
          action: "session.created",
          authority,
          client,
          createdAt: input.now,
          entityId: session.id,
          entityType: "session",
          metadata: ssoSessionCreatedAuditMetadata({
            deviceName: session.deviceName,
            evaluation,
            jitProvisioned: !existingStaff,
            userId: staffExternalKey
          }),
          request: input.request,
          requestId: input.requestId,
          tenantExternalKey: input.tenantExternalKey,
          tenantUuid
        });
        await dependencies.appendAuditLogEntry({
          action: "sso.claims.evaluated",
          authority,
          client,
          createdAt: input.now,
          entityId: evaluation.matchedMappingIds[0] ?? staffExternalKey,
          entityType: "sso_claim_mapping",
          metadata: dependencies.claimsEvaluatedAuditMetadata(evaluation),
          request: input.request,
          requestId: input.requestId,
          tenantExternalKey: input.tenantExternalKey,
          tenantUuid
        });

        return {
          session,
          sessionToken: issuedSession.sessionToken,
          ssoEvaluation: evaluation
        };
      }
    });
  }

  return { createEnterpriseSsoSessionInPostgres };
}
