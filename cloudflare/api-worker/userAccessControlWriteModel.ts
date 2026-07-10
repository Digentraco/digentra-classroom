import type { QueryResultRow } from "pg";
import { isRecord, isoTimestamp, nonEmptyString } from "./requestPrimitives";
import { sha256Hex } from "./cryptoPrimitives";
import { assertNoOutboxSecretFields } from "./aiOutboxEventPrimitives";
import type { PostgresClientLike } from "./postgresTransaction";
import { withWorkerPostgresTransaction } from "./postgresTransaction";
import type { WorkerDeprovisionUserInput } from "./userDeprovisionPrimitives";
import type { WorkerRolePermissionsInput } from "./rolePermissionsPrimitives";
import type { WorkerUserRolesInput } from "./userRolesPrimitives";

export type { WorkerDeprovisionUserInput } from "./userDeprovisionPrimitives";
export type { WorkerRolePermissionsInput } from "./rolePermissionsPrimitives";
export type { WorkerUserRolesInput } from "./userRolesPrimitives";

/**
 * These types are shared with dozens of other still-inline monolith read
 * routes and flows (session shapes, audit-log authority construction, the
 * admin-notification pipeline, and the request-body parsers for these four
 * routes all reuse the same session/authority/operational-record shapes),
 * so this module defines its own structurally-compatible local copies
 * instead of importing the monolith's, per the "shared types stay, new
 * module gets a compatible local copy" rule (established in Slice S2).
 */
export type EnterpriseRole =
  | "owner"
  | "school_admin"
  | "curriculum_lead"
  | "teacher"
  | "student"
  | "reviewer";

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

export type WorkerOperationalRecordWrite = {
  completedAt?: string | null;
  dueAt?: string | null;
  externalKey: string;
  occurredAt?: string | null;
  orderIndex: number;
  payload: Record<string, unknown>;
  recordType: string;
  relatedEntityId?: string | null;
  relatedEntityType?: string | null;
  severity?: string | null;
  startedAt?: string | null;
  status?: string | null;
  title?: string | null;
};

export type WorkerAdminNotificationSeverity = "info" | "warning" | "critical";

export type WorkerAdminNotification = {
  category: "security";
  createdAt: string;
  entityId?: string;
  entityType?: string;
  id: string;
  message: string;
  severity: WorkerAdminNotificationSeverity;
  status: "unread";
  tenantId: string;
  title: string;
};

export type WorkerRolePermission = {
  description: string;
  label: string;
  locked?: boolean;
  permissions: string[];
  role: EnterpriseRole;
};

export type WorkerUserRoleAccount = {
  email?: string;
  id: string;
  name: string;
  organizationUnitId?: string;
  organizationUnitName?: string;
  roles: EnterpriseRole[];
  status: string;
  tenantId: string;
  userType: "staff" | "student" | "service";
  userUuid: string;
};

export type WorkerUserRoleAccountResponse = Omit<WorkerUserRoleAccount, "userUuid">;

export type WorkerDeprovisionTargetAccount = {
  classroomId?: string;
  createdAt: string;
  email?: string;
  id: string;
  metadata: Record<string, unknown>;
  name: string;
  organizationUnitId?: string;
  roles: EnterpriseRole[];
  status: string;
  tenantId: string;
  userType: "staff" | "student" | "service";
  userUuid: string;
};

export type WorkerDeprovisionResult = {
  affectedAssignmentIds: string[];
  notificationId: string;
  revokedSessionIds: string[];
  userId: string;
  userType: "teacher" | "student";
};

const rolePermissionForUpdateSql = `
SELECT records.external_key, records.record_type, records.payload,
  records.payload_sha256, records.payload_integrity_version,
  records.updated_at
FROM enterprise_operational_records records
WHERE records.tenant_id = $1
  AND records.record_type = 'role_permission'
  AND records.external_key = $2
  AND records.deleted_at IS NULL
FOR UPDATE
`;
const userRoleAccountForUpdateSql = `
SELECT users.id::text AS user_uuid,
  users.external_key AS user_external_key,
  users.email::text AS user_email,
  users.name AS user_name,
  users.status AS user_status,
  users.user_type,
  organizations.external_key AS organization_unit_external_key,
  organizations.name AS organization_unit_name
FROM enterprise_users users
LEFT JOIN enterprise_organization_units organizations
  ON organizations.id = users.organization_unit_id
  AND organizations.tenant_id = users.tenant_id
  AND organizations.deleted_at IS NULL
WHERE users.tenant_id = $1
  AND users.external_key = $2
  AND users.deleted_at IS NULL
FOR UPDATE OF users
`;
const userRolesForUpdateSql = `
SELECT role
FROM enterprise_user_roles
WHERE tenant_id = $1
  AND user_id = $2
FOR UPDATE
`;
const userDeprovisionTargetForUpdateSql = `
SELECT users.id::text AS user_uuid,
  users.external_key AS user_external_key,
  users.email::text AS user_email,
  users.name AS user_name,
  users.status AS user_status,
  users.user_type,
  users.metadata,
  users.created_at,
  organizations.external_key AS organization_unit_external_key,
  COALESCE(array_agg(roles.role ORDER BY roles.role) FILTER (WHERE roles.role IS NOT NULL), '{}') AS roles
FROM enterprise_users users
LEFT JOIN enterprise_organization_units organizations
  ON organizations.id = users.organization_unit_id
  AND organizations.tenant_id = users.tenant_id
  AND organizations.deleted_at IS NULL
LEFT JOIN enterprise_user_roles roles
  ON roles.user_id = users.id
  AND roles.tenant_id = users.tenant_id
WHERE users.tenant_id = $1
  AND users.external_key = $2
  AND users.deleted_at IS NULL
GROUP BY users.id, organizations.id
FOR UPDATE OF users
`;
const userDeprovisionTeacherAffectedAssignmentsSql = `
SELECT assignments.external_key
FROM enterprise_assignments assignments
JOIN enterprise_classrooms classrooms
  ON classrooms.tenant_id = assignments.tenant_id
  AND classrooms.external_key = assignments.settings->>'classroomId'
  AND classrooms.deleted_at IS NULL
WHERE assignments.tenant_id = $1
  AND classrooms.teacher_user_id = $2::uuid
  AND assignments.deleted_at IS NULL
  AND assignments.status <> 'closed'
ORDER BY assignments.created_at DESC, assignments.external_key ASC
`;
const userDeprovisionStudentAffectedAssignmentsSql = `
SELECT assignments.external_key
FROM enterprise_assignments assignments
WHERE assignments.tenant_id = $1
  AND assignments.deleted_at IS NULL
  AND assignments.settings->>'classroomId' = $2
  AND COALESCE((assignments.settings->>'studentVisible')::boolean, false) = true
  AND assignments.status <> 'closed'
ORDER BY assignments.created_at DESC, assignments.external_key ASC
`;
const userDeprovisionActiveSessionsForUpdateSql = `
SELECT sessions.external_key, $3::text AS tenant_external_key,
  users.external_key AS user_external_key, users.name AS user_name,
  users.email AS user_email,
  COALESCE(sessions.metadata->'roles', '[]'::jsonb) AS roles,
  sessions.device_name,
  sessions.metadata->>'deviceTrustLevel' AS device_trust_level,
  sessions.metadata->>'deviceTrustAttestedAt' AS device_trust_attested_at,
  sessions.ip_address::text AS ip_address, sessions.status,
  sessions.created_at, sessions.last_seen_at, sessions.expires_at,
  sessions.revoked_at, sessions.metadata
FROM enterprise_sessions sessions
JOIN enterprise_users users
  ON users.id = sessions.user_id
  AND users.tenant_id = sessions.tenant_id
  AND users.deleted_at IS NULL
WHERE sessions.tenant_id = $1
  AND sessions.user_id = $2::uuid
  AND sessions.status = 'active'
  AND sessions.revoked_at IS NULL
FOR UPDATE OF sessions
`;
const enterpriseSessionRevokeSql = `
UPDATE enterprise_sessions sessions
SET status = 'revoked',
  revoked_at = $3::timestamptz,
  metadata = sessions.metadata || $4::jsonb
FROM enterprise_users users
WHERE sessions.tenant_id = $1
  AND sessions.external_key = $2
  AND sessions.status = 'active'
  AND sessions.revoked_at IS NULL
  AND users.id = sessions.user_id
  AND users.tenant_id = sessions.tenant_id
  AND users.deleted_at IS NULL
RETURNING sessions.external_key, $5::text AS tenant_external_key,
  users.external_key AS user_external_key, users.name AS user_name,
  users.email AS user_email,
  COALESCE(sessions.metadata->'roles', '[]'::jsonb) AS roles,
  sessions.device_name,
  sessions.metadata->>'deviceTrustLevel' AS device_trust_level,
  sessions.metadata->>'deviceTrustAttestedAt' AS device_trust_attested_at,
  sessions.ip_address::text AS ip_address, sessions.status,
  sessions.created_at, sessions.last_seen_at, sessions.expires_at,
  sessions.revoked_at, sessions.metadata
`;

function applyWorkerRolePermissionsUpdate(input: {
  existing: WorkerRolePermission;
  request: WorkerRolePermissionsInput;
}): WorkerRolePermission {
  return {
    ...input.existing,
    permissions: input.request.permissions
  };
}

function workerRolePermissionRecordWrite(input: {
  rolePermission: WorkerRolePermission;
}): WorkerOperationalRecordWrite {
  return {
    externalKey: input.rolePermission.role,
    orderIndex: 0,
    payload: {
      description: input.rolePermission.description,
      label: input.rolePermission.label,
      ...(input.rolePermission.locked !== undefined ? { locked: input.rolePermission.locked } : {}),
      permissions: input.rolePermission.permissions,
      role: input.rolePermission.role
    },
    recordType: "role_permission",
    title: input.rolePermission.label
  };
}

function rolePermissionsAuditMetadata(
  rolePermission: WorkerRolePermission
): Record<string, string | number | boolean | null> {
  return {
    permissionCount: rolePermission.permissions.length,
    permissions: rolePermission.permissions.join(","),
    role: rolePermission.role
  };
}

function userRoleAccountText(value: unknown, authorityName: string): string {
  const text = nonEmptyString(value);

  if (!text) {
    throw new Error(`${authorityName}_authority_invalid`);
  }

  return text;
}

function userRoleAccountType(value: unknown): WorkerUserRoleAccount["userType"] {
  const candidate = nonEmptyString(value);

  if (candidate === "staff" || candidate === "student" || candidate === "service") {
    return candidate;
  }

  throw new Error("user_role_account_type_authority_invalid");
}

function workerUserRoleAccountFromRow(input: {
  row: QueryResultRow;
  roles: EnterpriseRole[];
  tenantExternalKey: string;
}): WorkerUserRoleAccount {
  const email = nonEmptyString(input.row.user_email);
  const organizationUnitId = nonEmptyString(input.row.organization_unit_external_key);
  const organizationUnitName = nonEmptyString(input.row.organization_unit_name);

  return {
    ...(email ? { email } : {}),
    ...(organizationUnitId ? { organizationUnitId } : {}),
    ...(organizationUnitName ? { organizationUnitName } : {}),
    id: userRoleAccountText(input.row.user_external_key, "user_role_account_external_key"),
    name: userRoleAccountText(input.row.user_name, "user_role_account_name"),
    roles: input.roles,
    status: userRoleAccountText(input.row.user_status, "user_role_account_status"),
    tenantId: input.tenantExternalKey,
    userType: userRoleAccountType(input.row.user_type),
    userUuid: userRoleAccountText(input.row.user_uuid, "user_role_account_uuid")
  };
}

function workerUserRoleAccountResponse(account: WorkerUserRoleAccount): WorkerUserRoleAccountResponse {
  return {
    ...(account.email ? { email: account.email } : {}),
    id: account.id,
    name: account.name,
    ...(account.organizationUnitId ? { organizationUnitId: account.organizationUnitId } : {}),
    ...(account.organizationUnitName ? { organizationUnitName: account.organizationUnitName } : {}),
    roles: account.roles,
    status: account.status,
    tenantId: account.tenantId,
    userType: account.userType
  };
}

function userRolesAuditMetadata(roles: EnterpriseRole[]): Record<string, string | number | boolean | null> {
  return {
    roles: roles.join(",")
  };
}

function deprovisionedAuditMetadata(input: {
  affectedAssignmentIds: string[];
  notificationId: string;
  reason: string;
  revokedSessionIds: string[];
  target: WorkerDeprovisionTargetAccount;
  userType: "teacher" | "student";
}): Record<string, string | number | boolean | null> {
  return {
    affectedAssignmentCount: input.affectedAssignmentIds.length,
    classroomId: input.userType === "student" ? input.target.classroomId ?? null : null,
    notificationId: input.notificationId,
    reason: input.reason,
    revokedSessionCount: input.revokedSessionIds.length
  };
}

function deprovisionedSessionAuditMetadata(input: {
  session: EnterpriseSession;
  userId: string;
}): Record<string, string | number | boolean | null> {
  return {
    deviceName: input.session.deviceName,
    source: "deprovisioning",
    userId: input.userId
  };
}

/**
 * Every dependency below is shared with dozens of other still-inline
 * monolith read routes and flows (`userRoleFromRow` alone is already
 * injected into the S9/S10/S11 factories and the still-inline IdP
 * directory sync bulk-deprovisioning flow), so this module follows the
 * same shared-dependency-injection pattern used by every prior
 * write-model slice.
 */
export type UserAccessControlWriteModelDependencies<Config> = {
  appendAuditLogEntry(input: {
    action: string;
    authority: WorkerSessionAuthority;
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
  assertOperationalRecordPayloadDigest(row: {
    external_key: string;
    payload: unknown;
    payload_integrity_version: string | null;
    payload_sha256: string | null;
    record_type: string;
  }): Promise<void>;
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
  createAuthorizationError(status: 400 | 401 | 403 | 404 | 409 | 503, code: string): Error;
  enterpriseSessionForRevokeSql: string;
  enterpriseSessionFromRow(row: QueryResultRow, tenantExternalKey: string): EnterpriseSession;
  enterpriseSessionRolesFromValue(value: unknown): EnterpriseRole[];
  isEnterprisePermission(value: string): boolean;
  isEnterpriseRole(value: string): value is EnterpriseRole;
  normalizeRolePermissions(permissions: string[]): string[];
  normalizeStaffRoles(roles: EnterpriseRole[], allowOwner: boolean): EnterpriseRole[];
  requiredSessionProof(request: Request): string;
  serviceName: string;
  tenantExternalKeyToUuid(scope: string, externalKey: string | undefined): Promise<string>;
  timestampMs(value: unknown): number | undefined;
  upsertOperationalRecord(input: {
    client: PostgresClientLike;
    record: WorkerOperationalRecordWrite;
    tenantUuid: string;
  }): Promise<void>;
  userDeprovisionSessionsRevokeSql: string;
  userDeprovisionUpdateSql: string;
  userRoleFromRow(row: QueryResultRow): EnterpriseRole;
  userRolesDeleteSql: string;
  userRolesInsertSql: string;
  workerAdminNotificationRecordWrite(input: {
    notification: WorkerAdminNotification;
    occurredAt: string;
  }): WorkerOperationalRecordWrite;
};

export function createUserAccessControlWriteModel<Config>(
  dependencies: UserAccessControlWriteModelDependencies<Config>
): {
  deprovisionEnterpriseUserInPostgres(input: {
    audience: string;
    config: Config;
    connectionString: string;
    createPostgresClient(connectionString: string): PostgresClientLike;
    now: Date;
    request: Request;
    requestBody: WorkerDeprovisionUserInput;
    requestId: string;
    tenantExternalKey: string;
    userId: string;
  }): Promise<WorkerDeprovisionResult>;
  revokeEnterpriseSessionInPostgres(input: {
    audience: string;
    config: Config;
    connectionString: string;
    createPostgresClient(connectionString: string): PostgresClientLike;
    now: Date;
    request: Request;
    requestId: string;
    sessionId: string;
    tenantExternalKey: string;
  }): Promise<EnterpriseSession>;
  updateRolePermissionsInPostgres(input: {
    audience: string;
    config: Config;
    connectionString: string;
    createPostgresClient(connectionString: string): PostgresClientLike;
    now: Date;
    request: Request;
    requestBody: WorkerRolePermissionsInput;
    requestId: string;
    role: EnterpriseRole;
    tenantExternalKey: string;
  }): Promise<WorkerRolePermission>;
  updateUserRolesInPostgres(input: {
    audience: string;
    config: Config;
    connectionString: string;
    createPostgresClient(connectionString: string): PostgresClientLike;
    now: Date;
    request: Request;
    requestBody: WorkerUserRolesInput;
    requestId: string;
    tenantExternalKey: string;
    userId: string;
  }): Promise<WorkerUserRoleAccountResponse>;
} {
  function rolePermissionPayloadError(): Error {
    return new Error("invalid_role_permission_payload");
  }

  function requiredRolePermissionText(value: unknown, maxLength = 240): string {
    const text = nonEmptyString(value);

    if (!text || text.length > maxLength) {
      throw rolePermissionPayloadError();
    }

    return text;
  }

  function rolePermissionRole(value: unknown): EnterpriseRole {
    const role = nonEmptyString(value);

    if (!role || !dependencies.isEnterpriseRole(role)) {
      throw rolePermissionPayloadError();
    }

    return role;
  }

  function rolePermissionPermissions(value: unknown): string[] {
    if (!Array.isArray(value) || value.length < 1 || value.length > 20) {
      throw rolePermissionPayloadError();
    }

    return dependencies.normalizeRolePermissions(
      value.map((permission) => {
        const candidate = nonEmptyString(permission);

        if (!candidate || !dependencies.isEnterprisePermission(candidate)) {
          throw rolePermissionPayloadError();
        }

        return candidate;
      })
    );
  }

  async function rolePermissionFromOperationalRow(input: {
    expectedRole: EnterpriseRole;
    row: QueryResultRow;
  }): Promise<WorkerRolePermission> {
    await dependencies.assertOperationalRecordPayloadDigest({
      external_key: nonEmptyString(input.row.external_key) ?? "role_permission",
      payload: input.row.payload,
      payload_integrity_version: nonEmptyString(input.row.payload_integrity_version) ?? null,
      payload_sha256: nonEmptyString(input.row.payload_sha256) ?? null,
      record_type: "role_permission"
    });

    if (!isRecord(input.row.payload)) {
      throw rolePermissionPayloadError();
    }

    const role = rolePermissionRole(input.row.payload.role ?? input.row.external_key);

    if (input.row.external_key !== input.expectedRole || role !== input.expectedRole) {
      throw new Error("invalid_role_permission_authority");
    }

    const locked = input.row.payload.locked;

    if (locked !== undefined && typeof locked !== "boolean") {
      throw rolePermissionPayloadError();
    }

    if (role === "owner" && locked !== true) {
      throw rolePermissionPayloadError();
    }

    return {
      description: requiredRolePermissionText(input.row.payload.description),
      label: requiredRolePermissionText(input.row.payload.label, 120),
      ...(typeof locked === "boolean" ? { locked } : {}),
      permissions: rolePermissionPermissions(input.row.payload.permissions),
      role
    };
  }

  function userDeprovisionError(status: 400 | 401 | 403 | 404 | 409 | 503, code: string): Error {
    return dependencies.createAuthorizationError(status, code);
  }

  function userDeprovisionTargetFromRow(input: {
    row: QueryResultRow;
    tenantExternalKey: string;
  }): WorkerDeprovisionTargetAccount {
    const metadata = isRecord(input.row.metadata) ? input.row.metadata : {};
    const email = nonEmptyString(input.row.user_email);
    const organizationUnitId = nonEmptyString(input.row.organization_unit_external_key);
    const classroomId = nonEmptyString(metadata.classroomId);
    const createdAt = isoTimestamp(input.row.created_at);

    assertNoOutboxSecretFields(metadata, () => userDeprovisionError(409, "user_metadata_invalid"));

    if (!createdAt) {
      throw userDeprovisionError(409, "user_temporal_integrity_violation");
    }

    return {
      ...(classroomId ? { classroomId } : {}),
      createdAt,
      ...(email ? { email } : {}),
      id: userRoleAccountText(input.row.user_external_key, "user_deprovision_account_external_key"),
      metadata,
      name: userRoleAccountText(input.row.user_name, "user_deprovision_account_name"),
      ...(organizationUnitId ? { organizationUnitId } : {}),
      roles: dependencies.enterpriseSessionRolesFromValue(input.row.roles),
      status: userRoleAccountText(input.row.user_status, "user_deprovision_account_status"),
      tenantId: input.tenantExternalKey,
      userType: userRoleAccountType(input.row.user_type),
      userUuid: userRoleAccountText(input.row.user_uuid, "user_deprovision_account_uuid")
    };
  }

  function assertUserDeprovisionTargetAllowed(input: {
    actor: WorkerSessionAuthority;
    now: Date;
    request: WorkerDeprovisionUserInput;
    target: WorkerDeprovisionTargetAccount;
  }): void {
    if (input.target.id === input.actor.userExternalKey) {
      throw userDeprovisionError(409, "user_deprovision_self_blocked");
    }

    if (dependencies.timestampMs(input.target.createdAt)! > input.now.getTime()) {
      throw userDeprovisionError(409, "user_temporal_integrity_violation");
    }

    if (input.target.status === "deprovisioned") {
      throw userDeprovisionError(409, "user_already_deprovisioned");
    }

    if (
      (input.request.userType === "teacher" && input.target.userType !== "staff") ||
      (input.request.userType === "student" && input.target.userType !== "student")
    ) {
      throw userDeprovisionError(404, "user_deprovision_target_not_found");
    }

    if (input.request.userType === "student" && !input.target.classroomId) {
      throw userDeprovisionError(409, "student_classroom_authority_required");
    }
  }

  function assignmentIdsFromRows(rows: QueryResultRow[]): string[] {
    return rows.map((row) => {
      const externalKey = nonEmptyString(row.external_key);

      if (!externalKey) {
        throw userDeprovisionError(409, "assignment_authority_invalid");
      }

      return externalKey;
    });
  }

  async function deprovisionNotificationRecord(input: {
    affectedAssignmentIds: string[];
    authority: WorkerSessionAuthority;
    now: Date;
    revokedSessionIds: string[];
    target: WorkerDeprovisionTargetAccount;
    userType: "teacher" | "student";
  }): Promise<WorkerOperationalRecordWrite> {
    const severity: WorkerAdminNotificationSeverity =
      input.userType === "teacher" && input.affectedAssignmentIds.length ? "warning" : "info";
    const title = input.userType === "teacher" ? "Teacher deprovisioned" : "Student deprovisioned";
    const message =
      input.userType === "teacher"
        ? `${input.target.name} was deprovisioned. ${input.revokedSessionIds.length} active session(s) were revoked; ${input.affectedAssignmentIds.length} open assignment(s) may need ownership review.`
        : `${input.target.name} was deprovisioned. ${input.revokedSessionIds.length} active session(s) were revoked and student assignment access is now blocked.`;
    const hash = await sha256Hex(
      [input.target.tenantId, input.target.id, input.userType, input.now.toISOString()].join(":")
    );
    const notification: WorkerAdminNotification = {
      category: "security",
      createdAt: input.now.toISOString(),
      entityId: input.target.id,
      entityType: input.userType,
      id: `notification_deprovision_${hash.slice(0, 24)}`,
      message,
      severity,
      status: "unread",
      tenantId: input.target.tenantId,
      title
    };

    return dependencies.workerAdminNotificationRecordWrite({
      notification,
      occurredAt: input.now.toISOString()
    });
  }

  function userDeprovisionMetadataPatch(input: {
    authority: WorkerSessionAuthority;
    reason: string;
    userType: "teacher" | "student";
  }): Record<string, unknown> {
    const patch: Record<string, unknown> = {
      deprovisionedByName: input.authority.userName,
      deprovisionReason: input.reason
    };

    if (input.userType === "student") {
      patch.activeAssignments = 0;
    }

    assertNoOutboxSecretFields(patch, () => userDeprovisionError(409, "user_deprovision_metadata_invalid"));

    return patch;
  }

  function assertUserDeprovisionPersisted(input: {
    metadataPatch: Record<string, unknown>;
    nowIso: string;
    row: QueryResultRow | undefined;
    userId: string;
  }): void {
    if (
      !input.row ||
      input.row.external_key !== input.userId ||
      input.row.status !== "deprovisioned" ||
      isoTimestamp(input.row.deprovisioned_at) !== input.nowIso ||
      !isRecord(input.row.metadata)
    ) {
      throw userDeprovisionError(409, "user_deprovision_not_persisted");
    }

    for (const [key, value] of Object.entries(input.metadataPatch)) {
      if (input.row.metadata[key] !== value) {
        throw userDeprovisionError(409, "user_deprovision_not_persisted");
      }
    }
  }

  async function updateUserRolesInPostgres(input: {
    audience: string;
    config: Config;
    connectionString: string;
    createPostgresClient(connectionString: string): PostgresClientLike;
    now: Date;
    request: Request;
    requestBody: WorkerUserRolesInput;
    requestId: string;
    tenantExternalKey: string;
    userId: string;
  }): Promise<WorkerUserRoleAccountResponse> {
    const sessionProof = dependencies.requiredSessionProof(input.request);
    const tenantUuid = await dependencies.tenantExternalKeyToUuid(
      "enterprise_tenant",
      input.tenantExternalKey
    );

    return withWorkerPostgresTransaction({
      serviceName: dependencies.serviceName,
      clientEndError: "user_roles_write_model_client_end_failed",
      connectionString: input.connectionString,
      createPostgresClient: input.createPostgresClient,
      rollbackError: "user_roles_write_model_rollback_failed",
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

        const accountResult = await client.query(userRoleAccountForUpdateSql, [tenantUuid, input.userId]);
        const accountRow = accountResult.rows[0];

        if (!accountRow) {
          throw dependencies.createAuthorizationError(404, "staff_account_not_found");
        }

        const roleResult = await client.query(userRolesForUpdateSql, [
          tenantUuid,
          userRoleAccountText(accountRow.user_uuid, "user_role_account_uuid")
        ]);
        const existingRoles = roleResult.rows.map(dependencies.userRoleFromRow);
        const isTenantOwner = existingRoles.includes("owner");
        const target = workerUserRoleAccountFromRow({
          row: accountRow,
          roles: existingRoles,
          tenantExternalKey: input.tenantExternalKey
        });

        if (target.userType !== "staff" || target.status === "deprovisioned") {
          throw dependencies.createAuthorizationError(404, "staff_account_not_found");
        }

        const roles = dependencies.normalizeStaffRoles(input.requestBody.roles, isTenantOwner);

        if (isTenantOwner && !roles.includes("owner")) {
          throw dependencies.createAuthorizationError(409, "tenant_owner_role_required");
        }

        const grantedAt = input.now.toISOString();
        const grantedByUserUuid = authority.userUuid === target.userUuid ? null : authority.userUuid;

        await client.query(dependencies.userRolesDeleteSql, [tenantUuid, target.userUuid]);

        const insertResult = await client.query(dependencies.userRolesInsertSql, [
          tenantUuid,
          target.userUuid,
          grantedByUserUuid,
          grantedAt,
          roles
        ]);
        const persistedRoles = insertResult.rows.map(dependencies.userRoleFromRow);

        if (
          persistedRoles.length !== roles.length ||
          persistedRoles.some((role, index) => role !== roles[index])
        ) {
          throw dependencies.createAuthorizationError(409, "user_roles_not_persisted");
        }

        const updatedUser = {
          ...target,
          roles: persistedRoles
        };

        await dependencies.appendAuditLogEntry({
          action: "rbac.user_roles.updated",
          authority,
          client,
          createdAt: input.now,
          entityId: updatedUser.id,
          entityType: "teacher",
          metadata: userRolesAuditMetadata(updatedUser.roles),
          request: input.request,
          requestId: input.requestId,
          tenantExternalKey: input.tenantExternalKey,
          tenantUuid
        });

        return workerUserRoleAccountResponse(updatedUser);
      }
    });
  }

  async function deprovisionEnterpriseUserInPostgres(input: {
    audience: string;
    config: Config;
    connectionString: string;
    createPostgresClient(connectionString: string): PostgresClientLike;
    now: Date;
    request: Request;
    requestBody: WorkerDeprovisionUserInput;
    requestId: string;
    tenantExternalKey: string;
    userId: string;
  }): Promise<WorkerDeprovisionResult> {
    const sessionProof = dependencies.requiredSessionProof(input.request);
    const tenantUuid = await dependencies.tenantExternalKeyToUuid(
      "enterprise_tenant",
      input.tenantExternalKey
    );

    return withWorkerPostgresTransaction({
      serviceName: dependencies.serviceName,
      clientEndError: "user_deprovision_write_model_client_end_failed",
      connectionString: input.connectionString,
      createPostgresClient: input.createPostgresClient,
      rollbackError: "user_deprovision_write_model_rollback_failed",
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

        const targetResult = await client.query(userDeprovisionTargetForUpdateSql, [
          tenantUuid,
          input.userId
        ]);
        const target = targetResult.rows[0]
          ? userDeprovisionTargetFromRow({
              row: targetResult.rows[0],
              tenantExternalKey: input.tenantExternalKey
            })
          : undefined;

        if (!target) {
          throw userDeprovisionError(404, "user_deprovision_target_not_found");
        }

        assertUserDeprovisionTargetAllowed({
          actor: authority,
          now: input.now,
          request: input.requestBody,
          target
        });

        const assignmentResult = await client.query(
          input.requestBody.userType === "teacher"
            ? userDeprovisionTeacherAffectedAssignmentsSql
            : userDeprovisionStudentAffectedAssignmentsSql,
          input.requestBody.userType === "teacher"
            ? [tenantUuid, target.userUuid]
            : [tenantUuid, target.classroomId ?? ""]
        );
        const affectedAssignmentIds = assignmentIdsFromRows(assignmentResult.rows);
        const sessionResult = await client.query(userDeprovisionActiveSessionsForUpdateSql, [
          tenantUuid,
          target.userUuid,
          input.tenantExternalKey
        ]);
        const activeSessions = sessionResult.rows.map((row) =>
          dependencies.enterpriseSessionFromRow(row, input.tenantExternalKey)
        );
        const revokedSessionIds = activeSessions.map((session) => session.id);
        const nowIso = input.now.toISOString();
        const metadataPatch = userDeprovisionMetadataPatch({
          authority,
          reason: input.requestBody.reason,
          userType: input.requestBody.userType
        });
        const notification = await deprovisionNotificationRecord({
          affectedAssignmentIds,
          authority,
          now: input.now,
          revokedSessionIds,
          target,
          userType: input.requestBody.userType
        });
        const updateResult = await client.query(dependencies.userDeprovisionUpdateSql, [
          tenantUuid,
          target.id,
          nowIso,
          metadataPatch
        ]);

        assertUserDeprovisionPersisted({
          metadataPatch,
          nowIso,
          row: updateResult.rows[0],
          userId: target.id
        });

        if (revokedSessionIds.length) {
          const revokeMetadata = {
            revokedByExternalKey: authority.userExternalKey,
            revokedByName: authority.userName,
            revokedVia: "user-deprovisioning"
          };

          assertNoOutboxSecretFields(revokeMetadata, () =>
            userDeprovisionError(409, "session_revoke_metadata_invalid")
          );

          const revokeResult = await client.query(dependencies.userDeprovisionSessionsRevokeSql, [
            tenantUuid,
            revokedSessionIds,
            nowIso,
            revokeMetadata,
            input.tenantExternalKey
          ]);
          const persistedSessionIds = revokeResult.rows.map(
            (row) => dependencies.enterpriseSessionFromRow(row, input.tenantExternalKey).id
          );

          if (
            persistedSessionIds.length !== revokedSessionIds.length ||
            revokedSessionIds.some((sessionId) => !persistedSessionIds.includes(sessionId))
          ) {
            throw userDeprovisionError(409, "deprovision_sessions_not_revoked");
          }
        }

        await dependencies.upsertOperationalRecord({
          client,
          record: notification,
          tenantUuid
        });
        await dependencies.appendAuditLogEntry({
          action: input.requestBody.userType === "teacher" ? "teacher.deprovisioned" : "student.deprovisioned",
          authority,
          client,
          createdAt: input.now,
          entityId: target.id,
          entityType: input.requestBody.userType,
          metadata: deprovisionedAuditMetadata({
            affectedAssignmentIds,
            notificationId: notification.externalKey,
            reason: input.requestBody.reason,
            revokedSessionIds,
            target,
            userType: input.requestBody.userType
          }),
          request: input.request,
          requestId: input.requestId,
          tenantExternalKey: input.tenantExternalKey,
          tenantUuid
        });

        for (const session of activeSessions) {
          await dependencies.appendAuditLogEntry({
            action: "session.revoked",
            authority,
            client,
            createdAt: input.now,
            entityId: session.id,
            entityType: "session",
            metadata: deprovisionedSessionAuditMetadata({
              session,
              userId: target.id
            }),
            request: input.request,
            requestId: input.requestId,
            tenantExternalKey: input.tenantExternalKey,
            tenantUuid
          });
        }

        return {
          affectedAssignmentIds,
          notificationId: notification.externalKey,
          revokedSessionIds,
          userId: target.id,
          userType: input.requestBody.userType
        };
      }
    });
  }

  async function updateRolePermissionsInPostgres(input: {
    audience: string;
    config: Config;
    connectionString: string;
    createPostgresClient(connectionString: string): PostgresClientLike;
    now: Date;
    request: Request;
    requestBody: WorkerRolePermissionsInput;
    requestId: string;
    role: EnterpriseRole;
    tenantExternalKey: string;
  }): Promise<WorkerRolePermission> {
    const sessionProof = dependencies.requiredSessionProof(input.request);
    const tenantUuid = await dependencies.tenantExternalKeyToUuid(
      "enterprise_tenant",
      input.tenantExternalKey
    );

    return withWorkerPostgresTransaction({
      serviceName: dependencies.serviceName,
      clientEndError: "role_permissions_write_model_client_end_failed",
      connectionString: input.connectionString,
      createPostgresClient: input.createPostgresClient,
      rollbackError: "role_permissions_write_model_rollback_failed",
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

        if (input.role === "owner") {
          throw dependencies.createAuthorizationError(409, "role_permissions_locked");
        }

        const rolePermissionResult = await client.query(rolePermissionForUpdateSql, [
          tenantUuid,
          input.role
        ]);
        const existing = rolePermissionResult.rows[0]
          ? await rolePermissionFromOperationalRow({
              expectedRole: input.role,
              row: rolePermissionResult.rows[0]
            })
          : undefined;

        if (!existing) {
          throw dependencies.createAuthorizationError(404, "role_permissions_not_found");
        }

        if (existing.locked) {
          throw dependencies.createAuthorizationError(409, "role_permissions_locked");
        }

        const rolePermission = applyWorkerRolePermissionsUpdate({
          existing,
          request: input.requestBody
        });

        await dependencies.upsertOperationalRecord({
          client,
          record: workerRolePermissionRecordWrite({
            rolePermission
          }),
          tenantUuid
        });
        await dependencies.appendAuditLogEntry({
          action: "rbac.role_permissions.updated",
          authority,
          client,
          createdAt: input.now,
          entityId: input.role,
          entityType: "role",
          metadata: rolePermissionsAuditMetadata(rolePermission),
          request: input.request,
          requestId: input.requestId,
          tenantExternalKey: input.tenantExternalKey,
          tenantUuid
        });

        return rolePermission;
      }
    });
  }

  async function revokeEnterpriseSessionInPostgres(input: {
    audience: string;
    config: Config;
    connectionString: string;
    createPostgresClient(connectionString: string): PostgresClientLike;
    now: Date;
    request: Request;
    requestId: string;
    sessionId: string;
    tenantExternalKey: string;
  }): Promise<EnterpriseSession> {
    const sessionProof = dependencies.requiredSessionProof(input.request);
    const tenantUuid = await dependencies.tenantExternalKeyToUuid(
      "enterprise_tenant",
      input.tenantExternalKey
    );

    return withWorkerPostgresTransaction({
      serviceName: dependencies.serviceName,
      clientEndError: "session_revoke_write_model_client_end_failed",
      connectionString: input.connectionString,
      createPostgresClient: input.createPostgresClient,
      rollbackError: "session_revoke_write_model_rollback_failed",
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

        const existingResult = await client.query(dependencies.enterpriseSessionForRevokeSql, [
          tenantUuid,
          input.sessionId
        ]);
        const existingSession = existingResult.rows[0]
          ? dependencies.enterpriseSessionFromRow(existingResult.rows[0], input.tenantExternalKey)
          : undefined;

        if (!existingSession) {
          throw dependencies.createAuthorizationError(404, "session_not_found");
        }

        if (existingSession.status !== "active") {
          throw dependencies.createAuthorizationError(409, "session_not_revocable");
        }

        const revokedAt = input.now.toISOString();
        const metadataPatch = {
          revokedByExternalKey: authority.userExternalKey,
          revokedByName: authority.userName,
          revokedVia: "cloudflare-worker"
        };

        assertNoOutboxSecretFields(metadataPatch, () =>
          dependencies.createAuthorizationError(409, "invalid_enterprise_session_payload")
        );

        const updateResult = await client.query(enterpriseSessionRevokeSql, [
          tenantUuid,
          input.sessionId,
          revokedAt,
          metadataPatch,
          input.tenantExternalKey
        ]);
        const revokedSession = updateResult.rows[0]
          ? dependencies.enterpriseSessionFromRow(updateResult.rows[0], input.tenantExternalKey)
          : undefined;

        if (
          !revokedSession ||
          revokedSession.status !== "revoked" ||
          revokedSession.revokedAt !== revokedAt
        ) {
          throw dependencies.createAuthorizationError(409, "session_not_revocable");
        }

        await dependencies.appendAuditLogEntry({
          action: "session.revoked",
          authority,
          client,
          createdAt: input.now,
          entityId: input.sessionId,
          entityType: "session",
          metadata: {
            deviceName: existingSession.deviceName,
            userId: existingSession.userId
          },
          request: input.request,
          requestId: input.requestId,
          tenantExternalKey: input.tenantExternalKey,
          tenantUuid
        });

        return revokedSession;
      }
    });
  }

  return {
    deprovisionEnterpriseUserInPostgres,
    revokeEnterpriseSessionInPostgres,
    updateRolePermissionsInPostgres,
    updateUserRolesInPostgres
  };
}
