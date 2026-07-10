import type { QueryResultRow } from "pg";
import type { WorkerAccessReviewCompletionInput } from "./accessReviewCompletionPrimitives";
import type { WorkerAccessReviewCreationInput } from "./accessReviewCreationPrimitives";
import type { WorkerAccessReviewHardeningInput } from "./accessReviewHardeningPrimitives";
import { isRecord, isoTimestamp, nonEmptyString, nonNegativeInteger } from "./requestPrimitives";
import { sha256Hex } from "./cryptoPrimitives";
import { buildEnterpriseSessionRiskAssessment } from "../../src/features/enterprise/enterpriseSessionSecurityPolicy";
import type { PostgresClientLike } from "./postgresTransaction";
import { withWorkerPostgresTransaction } from "./postgresTransaction";

export type { WorkerAccessReviewCompletionInput } from "./accessReviewCompletionPrimitives";
export type { WorkerAccessReviewCreationInput } from "./accessReviewCreationPrimitives";
export type { WorkerAccessReviewHardeningInput } from "./accessReviewHardeningPrimitives";

/**
 * These types are shared with dozens of other still-inline monolith read
 * routes and flows (session risk assessment, audit-log authority
 * construction, and the request-body parsers for these three routes all
 * reuse the same session/authority shapes), so this module defines its
 * own structurally-compatible local copies instead of importing the
 * monolith's, per the "shared types stay, new module gets a compatible
 * local copy" rule (established in Slice S2).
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

export type AccessReviewFindingSeverity = "info" | "warning" | "critical";
export type AccessReviewFindingUserType = "owner" | "teacher" | "student" | "session" | "role";

export type WorkerAccessReviewFinding = {
  id: string;
  issue: string;
  recommendedAction: string;
  severity: AccessReviewFindingSeverity;
  status: "open" | "resolved";
  userId?: string;
  userName?: string;
  userType: AccessReviewFindingUserType;
};

export type WorkerAccessReview = {
  activeSessions: number;
  completedAt?: string;
  completionNote?: string;
  createdAt: string;
  deprovisionedAccounts: number;
  findings: WorkerAccessReviewFinding[];
  id: string;
  periodEnd: string;
  periodStart: string;
  privilegedAccounts: number;
  reviewerId: string;
  reviewerName: string;
  reviewerRoles: EnterpriseRole[];
  status: "open" | "completed";
  tenantId: string;
  totalStaffAccounts: number;
  totalStudentAccounts: number;
  resolvedFindingCount?: number;
};

export type WorkerAccessReviewCounts = {
  activeSessions: number;
  deprovisionedAccounts: number;
  privilegedAccounts: number;
  totalStaffAccounts: number;
  totalStudentAccounts: number;
};

const workerAccessReviewFindingSeverities = new Set<AccessReviewFindingSeverity>([
  "critical",
  "info",
  "warning"
]);
const workerAccessReviewFindingUserTypes = new Set<AccessReviewFindingUserType>([
  "owner",
  "role",
  "session",
  "student",
  "teacher"
]);
const workerPrivilegedReviewPermissions = [
  "security.manage",
  "data.manage",
  "billing.manage",
  "implementation.manage",
  "reports.export"
] as const;
const workerPrivilegedReviewPermissionSet = new Set<string>(workerPrivilegedReviewPermissions);

const accessReviewCountsSql = `
WITH privileged_roles AS (
  SELECT records.external_key AS role
  FROM enterprise_operational_records records
  WHERE records.tenant_id = $1
    AND records.record_type = 'role_permission'
    AND records.deleted_at IS NULL
    AND records.payload->'permissions' ?| $2::text[]
)
SELECT
  (
    SELECT COUNT(*)::int
    FROM enterprise_users users
    WHERE users.tenant_id = $1
      AND users.user_type = 'staff'
      AND users.deleted_at IS NULL
  ) AS total_staff_accounts,
  (
    SELECT COUNT(*)::int
    FROM enterprise_users users
    WHERE users.tenant_id = $1
      AND users.user_type = 'student'
      AND users.deleted_at IS NULL
  ) AS total_student_accounts,
  (
    SELECT COUNT(*)::int
    FROM enterprise_sessions sessions
    WHERE sessions.tenant_id = $1
      AND sessions.status = 'active'
  ) AS active_sessions,
  (
    SELECT COUNT(DISTINCT users.id)::int
    FROM enterprise_users users
    JOIN enterprise_user_roles roles
      ON roles.tenant_id = users.tenant_id
      AND roles.user_id = users.id
    JOIN privileged_roles
      ON privileged_roles.role = roles.role
    WHERE users.tenant_id = $1
      AND users.user_type = 'staff'
      AND users.status = 'active'
      AND users.deleted_at IS NULL
  ) AS privileged_accounts,
  (
    SELECT COUNT(*)::int
    FROM enterprise_users users
    WHERE users.tenant_id = $1
      AND users.user_type IN ('staff', 'student')
      AND users.status = 'deprovisioned'
      AND users.deleted_at IS NULL
  ) AS deprovisioned_accounts
`;
const accessReviewSessionsSql = `
SELECT sessions.external_key,
  $2::text AS tenant_external_key,
  users.external_key AS user_external_key,
  users.email::text AS user_email,
  users.name AS user_name,
  COALESCE(array_agg(roles.role ORDER BY roles.role) FILTER (WHERE roles.role IS NOT NULL), '{}') AS roles,
  sessions.status,
  sessions.device_name,
  sessions.ip_address::text AS ip_address,
  sessions.created_at,
  sessions.last_seen_at,
  sessions.expires_at,
  sessions.revoked_at,
  sessions.metadata->>'deviceTrustLevel' AS device_trust_level,
  sessions.metadata->>'deviceTrustAttestedAt' AS device_trust_attested_at,
  sessions.token_hash,
  sessions.metadata
FROM enterprise_sessions sessions
LEFT JOIN enterprise_users users
  ON users.id = sessions.user_id
  AND users.tenant_id = sessions.tenant_id
  AND users.deleted_at IS NULL
LEFT JOIN enterprise_user_roles roles
  ON roles.user_id = users.id
  AND roles.tenant_id = sessions.tenant_id
WHERE sessions.tenant_id = $1
  AND sessions.status = 'active'
GROUP BY sessions.id, sessions.external_key, users.id, users.external_key, users.email, users.name
ORDER BY sessions.last_seen_at DESC
`;
const accessReviewUsersSql = `
SELECT users.external_key,
  users.name,
  users.status,
  users.user_type,
  COALESCE(array_agg(roles.role ORDER BY roles.role) FILTER (WHERE roles.role IS NOT NULL), '{}') AS roles
FROM enterprise_users users
LEFT JOIN enterprise_user_roles roles
  ON roles.user_id = users.id
  AND roles.tenant_id = users.tenant_id
WHERE users.tenant_id = $1
  AND users.user_type IN ('staff', 'student')
  AND users.deleted_at IS NULL
GROUP BY users.id
ORDER BY users.user_type ASC, users.name ASC
`;
const accessReviewExpiredInvitationsSql = `
SELECT invitations.external_key,
  invitations.email::text AS email,
  invitations.name,
  invitations.expires_at
FROM enterprise_invitations invitations
WHERE invitations.tenant_id = $1
  AND invitations.status = 'pending'
  AND invitations.deleted_at IS NULL
  AND invitations.expires_at <= $2::timestamptz
ORDER BY invitations.expires_at ASC, invitations.external_key ASC
`;
const accessReviewPrivilegedRolePermissionsSql = `
SELECT records.external_key AS role,
  records.payload->'permissions' AS permissions
FROM enterprise_operational_records records
WHERE records.tenant_id = $1
  AND records.record_type = 'role_permission'
  AND records.deleted_at IS NULL
  AND records.payload->'permissions' ?| $2::text[]
ORDER BY records.external_key ASC
`;
const accessReviewInsertSql = `
INSERT INTO enterprise_access_reviews (
  id,
  tenant_id,
  reviewer_user_id,
  external_key,
  status,
  period_start,
  period_end,
  reviewer_name,
  reviewer_roles,
  total_staff_accounts,
  total_student_accounts,
  active_sessions,
  privileged_accounts,
  deprovisioned_accounts,
  findings,
  resolved_finding_count,
  completion_note,
  completed_at,
  created_at,
  updated_at,
  deleted_at
)
VALUES (
  $1::uuid,
  $2::uuid,
  $3::uuid,
  $4,
  'open',
  $5::timestamptz,
  $6::timestamptz,
  $7,
  $8::jsonb,
  $9,
  $10,
  $11,
  $12,
  $13,
  $14::jsonb,
  NULL,
  NULL,
  NULL,
  $15::timestamptz,
  $15::timestamptz,
  NULL
)
RETURNING external_key,
  status,
  period_start,
  period_end,
  reviewer_name,
  reviewer_roles,
  total_staff_accounts,
  total_student_accounts,
  active_sessions,
  privileged_accounts,
  deprovisioned_accounts,
  findings,
  created_at
`;
const accessReviewForCompletionForUpdateSql = `
SELECT reviews.external_key,
  reviews.status,
  reviews.period_start,
  reviews.period_end,
  reviewers.external_key AS reviewer_external_key,
  reviews.reviewer_name,
  reviews.reviewer_roles,
  reviews.total_staff_accounts,
  reviews.total_student_accounts,
  reviews.active_sessions,
  reviews.privileged_accounts,
  reviews.deprovisioned_accounts,
  reviews.findings,
  reviews.resolved_finding_count,
  reviews.completion_note,
  reviews.completed_at,
  reviews.created_at
FROM enterprise_access_reviews reviews
LEFT JOIN enterprise_users reviewers
  ON reviewers.id = reviews.reviewer_user_id
  AND reviewers.tenant_id = reviews.tenant_id
  AND reviewers.deleted_at IS NULL
WHERE reviews.tenant_id = $1
  AND reviews.external_key = $2
  AND reviews.deleted_at IS NULL
FOR UPDATE OF reviews
`;
const accessReviewCompleteSql = `
UPDATE enterprise_access_reviews
SET status = 'completed',
  findings = $3::jsonb,
  resolved_finding_count = $4,
  completion_note = $5,
  completed_at = $6::timestamptz,
  updated_at = $6::timestamptz
WHERE tenant_id = $1
  AND external_key = $2
  AND status = 'open'
  AND deleted_at IS NULL
RETURNING external_key,
  status,
  period_start,
  period_end,
  reviewer_name,
  reviewer_roles,
  total_staff_accounts,
  total_student_accounts,
  active_sessions,
  privileged_accounts,
  deprovisioned_accounts,
  findings,
  resolved_finding_count,
  completion_note,
  completed_at,
  created_at
`;
const accessReviewReadinessCandidateForUpdateSql = `
SELECT reviews.external_key,
  reviews.status,
  reviews.period_start,
  reviews.period_end,
  reviewers.external_key AS reviewer_external_key,
  reviews.reviewer_name,
  reviews.reviewer_roles,
  reviews.total_staff_accounts,
  reviews.total_student_accounts,
  reviews.active_sessions,
  reviews.privileged_accounts,
  reviews.deprovisioned_accounts,
  reviews.findings,
  reviews.resolved_finding_count,
  reviews.completion_note,
  reviews.completed_at,
  reviews.created_at
FROM enterprise_access_reviews reviews
LEFT JOIN enterprise_users reviewers
  ON reviewers.id = reviews.reviewer_user_id
  AND reviewers.tenant_id = reviews.tenant_id
  AND reviewers.deleted_at IS NULL
WHERE reviews.tenant_id = $1
  AND reviews.status IN ('completed', 'open')
  AND reviews.deleted_at IS NULL
ORDER BY
  CASE WHEN reviews.status = 'completed' THEN 0 ELSE 1 END ASC,
  reviews.updated_at DESC,
  reviews.created_at DESC,
  reviews.external_key ASC
LIMIT 1
FOR UPDATE OF reviews
`;

function accessReviewCountsFromRow(row: QueryResultRow | undefined): WorkerAccessReviewCounts {
  return {
    activeSessions: nonNegativeInteger(row?.active_sessions, 0),
    deprovisionedAccounts: nonNegativeInteger(row?.deprovisioned_accounts, 0),
    privilegedAccounts: nonNegativeInteger(row?.privileged_accounts, 0),
    totalStaffAccounts: nonNegativeInteger(row?.total_staff_accounts, 0),
    totalStudentAccounts: nonNegativeInteger(row?.total_student_accounts, 0)
  };
}

function accessReviewAuthorityText(value: unknown, authorityName: string): string {
  const text = nonEmptyString(value);

  if (!text) {
    throw new Error(`${authorityName}_authority_invalid`);
  }

  return text;
}

async function accessReviewFinding(
  input: Omit<WorkerAccessReviewFinding, "id" | "status">
): Promise<WorkerAccessReviewFinding> {
  const hash = await sha256Hex(
    [
      input.severity,
      input.userType,
      input.userId ?? "",
      input.userName ?? "",
      input.issue,
      input.recommendedAction
    ].join(":")
  );

  return {
    ...input,
    id: `access_finding_${hash.slice(0, 24)}`,
    status: "open"
  };
}

async function accessReviewSessionFindings(input: {
  nowMs: number;
  sessions: EnterpriseSession[];
}): Promise<WorkerAccessReviewFinding[]> {
  const findings: WorkerAccessReviewFinding[] = [];

  for (const session of input.sessions) {
    const assessment = buildEnterpriseSessionRiskAssessment(session, input.nowMs);

    if (assessment.reasonCodes.includes("expired_session")) {
      findings.push(
        await accessReviewFinding({
          issue: "Active session has passed its expiration time.",
          recommendedAction: "Revoke or expire the stale session before completing access review.",
          severity: "warning",
          userId: session.userId,
          userName: session.userName,
          userType: "session"
        })
      );
    }

    if (assessment.reasonCodes.includes("reauth_due")) {
      findings.push(
        await accessReviewFinding({
          issue: "Active session is due for enterprise re-authentication.",
          recommendedAction: "Force IdP re-authentication before completing access review.",
          severity: "warning",
          userId: session.userId,
          userName: session.userName,
          userType: "session"
        })
      );
    }

    if (
      assessment.reasonCodes.includes("untrusted_device") ||
      assessment.reasonCodes.includes("expired_policy_exception")
    ) {
      findings.push(
        await accessReviewFinding({
          issue: `Active session is on an ${session.deviceTrustLevel ?? "untrusted"} device.`,
          recommendedAction:
            "Require device trust attestation or revoke the session before access review attestation.",
          severity: session.roles.some((role) => role !== "student") ? "critical" : "warning",
          userId: session.userId,
          userName: session.userName,
          userType: "session"
        })
      );
    }
  }

  return findings;
}

async function accessReviewExpiredInvitationFindings(
  rows: QueryResultRow[]
): Promise<WorkerAccessReviewFinding[]> {
  const findings: WorkerAccessReviewFinding[] = [];

  for (const row of rows) {
    const userName =
      nonEmptyString(row.name) ??
      nonEmptyString(row.email) ??
      accessReviewAuthorityText(row.external_key, "access_review_invitation_external_key");

    findings.push(
      await accessReviewFinding({
        issue: "Pending staff invitation is expired but still open.",
        recommendedAction: "Revoke the expired invitation or issue a new invitation.",
        severity: "warning",
        userName,
        userType: "teacher"
      })
    );
  }

  return findings;
}

function accessReviewFindingsWithResolvedIds(input: {
  review: WorkerAccessReview;
  resolvedFindingIds: Set<string>;
}): WorkerAccessReviewFinding[] {
  return input.review.findings.map((finding) =>
    input.resolvedFindingIds.has(finding.id)
      ? {
          ...finding,
          status: "resolved" as const
        }
      : finding
  );
}

function accessReviewCreatedAuditMetadata(
  review: WorkerAccessReview
): Record<string, string | number | boolean | null> {
  return {
    activeSessions: review.activeSessions,
    criticalFindings: review.findings.filter((finding) => finding.severity === "critical").length,
    findingCount: review.findings.length,
    notificationId: null,
    privilegedAccounts: review.privilegedAccounts
  };
}

function accessReviewCompletedAuditMetadata(input: {
  completionNote: string;
  nextFindings: WorkerAccessReviewFinding[];
}): Record<string, string | number | boolean | null> {
  return {
    completionNote: input.completionNote,
    findingCount: input.nextFindings.length,
    openFindingCount: input.nextFindings.filter((finding) => finding.status === "open").length,
    resolvedFindingCount: input.nextFindings.filter((finding) => finding.status === "resolved").length
  };
}

function defaultWorkerAccessReviewReadinessCompletionNote(authority: WorkerSessionAuthority): string {
  return `Renewal access review completed by ${authority.userName}; privileged access, sessions, and open findings were reviewed for procurement evidence.`;
}

function accessReviewReadinessCompletionInput(input: {
  authority: WorkerSessionAuthority;
  requestBody: WorkerAccessReviewHardeningInput;
  review: WorkerAccessReview;
}): WorkerAccessReviewCompletionInput {
  return {
    completionNote:
      input.requestBody.completionNote?.trim() ||
      defaultWorkerAccessReviewReadinessCompletionNote(input.authority),
    resolvedFindingIds: input.review.findings.map((finding) => finding.id)
  };
}

/**
 * Every dependency below is shared with dozens of other still-inline
 * monolith read routes and flows, so it follows the same
 * shared-dependency-injection pattern used by every prior write-model
 * slice. `EvidencePackets` is left as a generic type parameter because
 * `readPolicyReadinessEvidencePackets`'s return shape is a large,
 * monolith-local composite that this module never needs to fully
 * describe — it only spreads it into the harden command's return value.
 */
export type AccessReviewWriteModelDependencies<
  Config,
  EvidencePackets extends Record<string, unknown>
> = {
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
  createAuthorizationError(status: 400 | 404 | 409, code: string): Error;
  enterpriseSessionFromRow(row: QueryResultRow, tenantExternalKey: string): EnterpriseSession;
  enterpriseSessionRolesFromValue(value: unknown): EnterpriseRole[];
  isEnterprisePermission(value: string): boolean;
  isEnterpriseRole(value: string): value is EnterpriseRole;
  readPolicyReadinessEvidencePackets(input: {
    authority: WorkerSessionAuthority;
    client: PostgresClientLike;
    tenantExternalKey: string;
    tenantUuid: string;
  }): Promise<EvidencePackets>;
  requiredSessionProof(request: Request): string;
  serviceName: string;
  tenantExternalKeyToUuid(scope: string, externalKey: string | undefined): Promise<string>;
  timestampMs(value: unknown): number | undefined;
  workerAuditActorRoles(roles: string[]): string[];
};

export function createAccessReviewWriteModel<
  Config,
  EvidencePackets extends Record<string, unknown>
>(
  dependencies: AccessReviewWriteModelDependencies<Config, EvidencePackets>
): {
  completeAccessReviewInPostgres(input: {
    audience: string;
    config: Config;
    connectionString: string;
    createPostgresClient(connectionString: string): PostgresClientLike;
    now: Date;
    request: Request;
    requestBody: WorkerAccessReviewCompletionInput;
    requestId: string;
    reviewId: string;
    tenantExternalKey: string;
  }): Promise<WorkerAccessReview>;
  createAccessReviewInPostgres(input: {
    audience: string;
    config: Config;
    connectionString: string;
    createPostgresClient(connectionString: string): PostgresClientLike;
    now: Date;
    request: Request;
    requestBody: WorkerAccessReviewCreationInput;
    requestId: string;
    tenantExternalKey: string;
  }): Promise<WorkerAccessReview>;
  hardenAccessReviewReadinessInPostgres(input: {
    audience: string;
    config: Config;
    connectionString: string;
    createPostgresClient(connectionString: string): PostgresClientLike;
    now: Date;
    request: Request;
    requestBody: WorkerAccessReviewHardeningInput;
    requestId: string;
    tenantExternalKey: string;
  }): Promise<
    EvidencePackets & {
      completedReview: boolean;
      createdReview: boolean;
      review: WorkerAccessReview;
    }
  >;
} {
  function accessReviewUserRoles(value: unknown): EnterpriseRole[] {
    return dependencies.enterpriseSessionRolesFromValue(value);
  }

  function accessReviewRoleFromRow(row: QueryResultRow): EnterpriseRole {
    const role = nonEmptyString(row.role);

    if (!role || !dependencies.isEnterpriseRole(role)) {
      throw new Error("access_review_role_authority_invalid");
    }

    return role;
  }

  function accessReviewPermissionArray(value: unknown): string[] {
    if (!Array.isArray(value)) {
      throw new Error("access_review_permissions_authority_invalid");
    }

    return value.map((permission) => {
      const candidate = nonEmptyString(permission);

      if (!candidate || !dependencies.isEnterprisePermission(candidate)) {
        throw new Error("access_review_permissions_authority_invalid");
      }

      return candidate;
    });
  }

  function accessReviewPrivilegedRoleSet(rows: QueryResultRow[]): Set<EnterpriseRole> {
    return new Set(rows.map(accessReviewRoleFromRow));
  }

  async function accessReviewUserFindings(input: {
    privilegedRoles: Set<EnterpriseRole>;
    sessions: EnterpriseSession[];
    userRows: QueryResultRow[];
  }): Promise<WorkerAccessReviewFinding[]> {
    const sessionsByUserId = new Map<string, EnterpriseSession[]>();

    input.sessions.forEach((session) => {
      sessionsByUserId.set(session.userId, [
        ...(sessionsByUserId.get(session.userId) ?? []),
        session
      ]);
    });

    const findings: WorkerAccessReviewFinding[] = [];

    for (const row of input.userRows) {
      const userId = accessReviewAuthorityText(row.external_key, "access_review_user_external_key");
      const userName = accessReviewAuthorityText(row.name, "access_review_user_name");
      const status = accessReviewAuthorityText(row.status, "access_review_user_status");
      const userType = accessReviewAuthorityText(row.user_type, "access_review_user_type");
      const roles = accessReviewUserRoles(row.roles);
      const activeSessions = sessionsByUserId.get(userId) ?? [];

      if (userType === "staff") {
        if (status !== "active" && activeSessions.length) {
          findings.push(
            await accessReviewFinding({
              issue: "Inactive staff account still has active sessions.",
              recommendedAction: "Revoke active sessions or deprovision the account before attestation.",
              severity: "critical",
              userId,
              userName,
              userType: roles.includes("owner") ? "owner" : "teacher"
            })
          );
        }

        if (status === "active" && roles.some((role) => input.privilegedRoles.has(role))) {
          const privilegedRoles = roles.filter((role) => input.privilegedRoles.has(role));

          findings.push(
            await accessReviewFinding({
              issue: `Staff account holds privileged role(s): ${privilegedRoles.join(", ")}.`,
              recommendedAction: "Confirm privileged access is still needed for this review period.",
              severity:
                roles.includes("school_admin") || roles.includes("curriculum_lead") ? "info" : "warning",
              userId,
              userName,
              userType: roles.includes("owner") ? "owner" : "teacher"
            })
          );
        }
      }

      if (userType === "student" && status !== "active" && activeSessions.length) {
        findings.push(
          await accessReviewFinding({
            issue: "Inactive student account still has active sessions.",
            recommendedAction: "Revoke active sessions before completing access review.",
            severity: "critical",
            userId,
            userName,
            userType: "student"
          })
        );
      }
    }

    return findings;
  }

  async function accessReviewRolePermissionFindings(
    rows: QueryResultRow[]
  ): Promise<WorkerAccessReviewFinding[]> {
    const findings: WorkerAccessReviewFinding[] = [];

    for (const row of rows) {
      const role = accessReviewRoleFromRow(row);
      const permissions = accessReviewPermissionArray(row.permissions);

      if (
        (role === "teacher" || role === "student" || role === "reviewer") &&
        permissions.some((permission) => workerPrivilegedReviewPermissionSet.has(permission))
      ) {
        findings.push(
          await accessReviewFinding({
            issue: `${role} role includes privileged enterprise permission(s).`,
            recommendedAction: "Remove privileged permissions from broad or student-facing roles.",
            severity: "critical",
            userType: "role"
          })
        );
      }
    }

    return findings;
  }

  async function buildWorkerAccessReview(input: {
    authority: WorkerSessionAuthority;
    counts: WorkerAccessReviewCounts;
    expiredInvitationRows: QueryResultRow[];
    now: Date;
    periodEnd: string;
    periodStart: string;
    privilegedRolePermissionRows: QueryResultRow[];
    sessions: EnterpriseSession[];
    tenantExternalKey: string;
    userRows: QueryResultRow[];
  }): Promise<WorkerAccessReview> {
    const privilegedRoles = accessReviewPrivilegedRoleSet(input.privilegedRolePermissionRows);
    const findings = [
      ...(await accessReviewSessionFindings({
        nowMs: input.now.getTime(),
        sessions: input.sessions
      })),
      ...(await accessReviewUserFindings({
        privilegedRoles,
        sessions: input.sessions,
        userRows: input.userRows
      })),
      ...(await accessReviewRolePermissionFindings(input.privilegedRolePermissionRows)),
      ...(await accessReviewExpiredInvitationFindings(input.expiredInvitationRows))
    ];
    const reviewHash = await sha256Hex(
      [
        input.tenantExternalKey,
        input.authority.userExternalKey,
        input.periodStart,
        input.periodEnd,
        input.now.toISOString()
      ].join(":")
    );

    return {
      activeSessions: input.counts.activeSessions,
      createdAt: input.now.toISOString(),
      deprovisionedAccounts: input.counts.deprovisionedAccounts,
      findings,
      id: `access_review_${reviewHash.slice(0, 24)}`,
      periodEnd: input.periodEnd,
      periodStart: input.periodStart,
      privilegedAccounts: input.counts.privilegedAccounts,
      reviewerId: input.authority.userExternalKey,
      reviewerName: input.authority.userName,
      reviewerRoles: dependencies
        .workerAuditActorRoles(input.authority.roles)
        .filter((role): role is EnterpriseRole => dependencies.isEnterpriseRole(role)),
      status: "open",
      tenantId: input.tenantExternalKey,
      totalStaffAccounts: input.counts.totalStaffAccounts,
      totalStudentAccounts: input.counts.totalStudentAccounts
    };
  }

  function assertAccessReviewPersisted(input: {
    review: WorkerAccessReview;
    row: QueryResultRow | undefined;
  }): void {
    if (
      !input.row ||
      input.row.external_key !== input.review.id ||
      input.row.status !== "open" ||
      Number(input.row.total_staff_accounts) !== input.review.totalStaffAccounts ||
      Number(input.row.total_student_accounts) !== input.review.totalStudentAccounts ||
      Number(input.row.active_sessions) !== input.review.activeSessions ||
      Number(input.row.privileged_accounts) !== input.review.privilegedAccounts ||
      Number(input.row.deprovisioned_accounts) !== input.review.deprovisionedAccounts
    ) {
      throw dependencies.createAuthorizationError(409, "access_review_not_persisted");
    }
  }

  function accessReviewRowText(value: unknown, authorityName: string, maxLength = 800): string {
    const text = nonEmptyString(value);

    if (!text || text.length > maxLength) {
      throw dependencies.createAuthorizationError(409, `${authorityName}_invalid`);
    }

    return text;
  }

  function accessReviewRowIso(value: unknown, authorityName: string): string {
    const timestamp = isoTimestamp(value);

    if (!timestamp) {
      throw dependencies.createAuthorizationError(409, `${authorityName}_invalid`);
    }

    return timestamp;
  }

  function accessReviewRowOptionalIso(value: unknown, authorityName: string): string | undefined {
    if (value === null || value === undefined) {
      return undefined;
    }

    return accessReviewRowIso(value, authorityName);
  }

  function accessReviewRowCount(value: unknown, authorityName: string): number {
    const parsed =
      typeof value === "number"
        ? value
        : typeof value === "string" && value.trim()
          ? Number(value)
          : Number.NaN;

    if (!Number.isInteger(parsed) || parsed < 0) {
      throw dependencies.createAuthorizationError(409, `${authorityName}_invalid`);
    }

    return parsed;
  }

  function accessReviewRowStatus(value: unknown): "open" | "completed" {
    const status = nonEmptyString(value);

    if (status !== "open" && status !== "completed") {
      throw dependencies.createAuthorizationError(409, "access_review_status_invalid");
    }

    return status;
  }

  function accessReviewFindingStatus(value: unknown): "open" | "resolved" {
    const status = nonEmptyString(value);

    if (status !== "open" && status !== "resolved") {
      throw dependencies.createAuthorizationError(409, "access_review_finding_status_invalid");
    }

    return status;
  }

  function accessReviewFindingSeverity(value: unknown): AccessReviewFindingSeverity {
    const severity = nonEmptyString(value);

    if (!severity || !workerAccessReviewFindingSeverities.has(severity as AccessReviewFindingSeverity)) {
      throw dependencies.createAuthorizationError(409, "access_review_finding_severity_invalid");
    }

    return severity as AccessReviewFindingSeverity;
  }

  function accessReviewFindingUserType(value: unknown): AccessReviewFindingUserType {
    const userType = nonEmptyString(value);

    if (!userType || !workerAccessReviewFindingUserTypes.has(userType as AccessReviewFindingUserType)) {
      throw dependencies.createAuthorizationError(409, "access_review_finding_user_type_invalid");
    }

    return userType as AccessReviewFindingUserType;
  }

  function accessReviewFindingsFromRow(value: unknown): WorkerAccessReviewFinding[] {
    if (!Array.isArray(value) || value.length > 500) {
      throw dependencies.createAuthorizationError(409, "access_review_findings_invalid");
    }

    return value.map((finding) => {
      if (
        !isRecord(finding) ||
        Object.keys(finding).some(
          (key) =>
            ![
              "id",
              "issue",
              "recommendedAction",
              "severity",
              "status",
              "userId",
              "userName",
              "userType"
            ].includes(key)
        )
      ) {
        throw dependencies.createAuthorizationError(409, "access_review_finding_invalid");
      }

      const userId = nonEmptyString(finding.userId);
      const userName = nonEmptyString(finding.userName);

      return {
        id: accessReviewRowText(finding.id, "access_review_finding_id", 140),
        issue: accessReviewRowText(finding.issue, "access_review_finding_issue", 500),
        recommendedAction: accessReviewRowText(
          finding.recommendedAction,
          "access_review_finding_recommended_action",
          500
        ),
        severity: accessReviewFindingSeverity(finding.severity),
        status: accessReviewFindingStatus(finding.status),
        ...(userId ? { userId } : {}),
        ...(userName ? { userName } : {}),
        userType: accessReviewFindingUserType(finding.userType)
      };
    });
  }

  function accessReviewResolvedFindingCount(value: unknown): number | undefined {
    if (value === null || value === undefined) {
      return undefined;
    }

    return accessReviewRowCount(value, "access_review_resolved_finding_count");
  }

  function workerAccessReviewFromRow(input: {
    row: QueryResultRow;
    tenantExternalKey: string;
  }): WorkerAccessReview {
    const status = accessReviewRowStatus(input.row.status);
    const completedAt = accessReviewRowOptionalIso(input.row.completed_at, "access_review_completed_at");
    const completionNote =
      input.row.completion_note === null || input.row.completion_note === undefined
        ? undefined
        : accessReviewRowText(input.row.completion_note, "access_review_completion_note", 800);
    const resolvedFindingCount = accessReviewResolvedFindingCount(input.row.resolved_finding_count);

    return {
      activeSessions: accessReviewRowCount(input.row.active_sessions, "access_review_active_sessions"),
      ...(completedAt ? { completedAt } : {}),
      ...(completionNote ? { completionNote } : {}),
      createdAt: accessReviewRowIso(input.row.created_at, "access_review_created_at"),
      deprovisionedAccounts: accessReviewRowCount(
        input.row.deprovisioned_accounts,
        "access_review_deprovisioned_accounts"
      ),
      findings: accessReviewFindingsFromRow(input.row.findings),
      id: accessReviewRowText(input.row.external_key, "access_review_external_key", 160),
      periodEnd: accessReviewRowIso(input.row.period_end, "access_review_period_end"),
      periodStart: accessReviewRowIso(input.row.period_start, "access_review_period_start"),
      privilegedAccounts: accessReviewRowCount(
        input.row.privileged_accounts,
        "access_review_privileged_accounts"
      ),
      ...(resolvedFindingCount !== undefined ? { resolvedFindingCount } : {}),
      reviewerId: accessReviewRowText(
        input.row.reviewer_external_key,
        "access_review_reviewer_external_key",
        160
      ),
      reviewerName: accessReviewRowText(input.row.reviewer_name, "access_review_reviewer_name", 120),
      reviewerRoles: accessReviewUserRoles(input.row.reviewer_roles),
      status,
      tenantId: input.tenantExternalKey,
      totalStaffAccounts: accessReviewRowCount(
        input.row.total_staff_accounts,
        "access_review_total_staff_accounts"
      ),
      totalStudentAccounts: accessReviewRowCount(
        input.row.total_student_accounts,
        "access_review_total_student_accounts"
      )
    };
  }

  function assertWorkerAccessReviewCompletionAllowed(input: {
    completionNote: string;
    now: Date;
    review: WorkerAccessReview;
    nextFindings: WorkerAccessReviewFinding[];
  }): void {
    if (input.review.status === "completed") {
      throw dependencies.createAuthorizationError(409, "access_review_already_completed");
    }

    if (dependencies.timestampMs(input.review.createdAt)! > input.now.getTime()) {
      throw dependencies.createAuthorizationError(409, "access_review_temporal_integrity_violation");
    }

    if (!input.completionNote) {
      throw dependencies.createAuthorizationError(400, "invalid_request_body");
    }

    const openCriticalFindings = input.nextFindings.filter(
      (finding) => finding.status === "open" && finding.severity === "critical"
    );

    if (openCriticalFindings.length) {
      throw dependencies.createAuthorizationError(409, "access_review_critical_findings_open");
    }
  }

  function assertAccessReviewCompletionPersisted(input: {
    completedAt: string;
    completionNote: string;
    resolvedFindingCount: number;
    review: WorkerAccessReview | undefined;
    reviewId: string;
  }): WorkerAccessReview {
    if (
      !input.review ||
      input.review.id !== input.reviewId ||
      input.review.status !== "completed" ||
      input.review.completedAt !== input.completedAt ||
      input.review.completionNote !== input.completionNote ||
      input.review.resolvedFindingCount !== input.resolvedFindingCount
    ) {
      throw dependencies.createAuthorizationError(409, "access_review_completion_not_persisted");
    }

    return input.review;
  }

  async function createAccessReviewInTransaction(input: {
    authority: WorkerSessionAuthority;
    client: PostgresClientLike;
    now: Date;
    request: Request;
    requestBody: WorkerAccessReviewCreationInput;
    requestId: string;
    tenantExternalKey: string;
    tenantUuid: string;
  }): Promise<WorkerAccessReview> {
    const nowIso = input.now.toISOString();
    const periodEnd = input.requestBody.periodEnd ?? nowIso;
    const periodStart =
      input.requestBody.periodStart ?? new Date(input.now.getTime() - 90 * 24 * 60 * 60 * 1000).toISOString();

    if (new Date(periodStart).getTime() > new Date(periodEnd).getTime()) {
      throw dependencies.createAuthorizationError(400, "invalid_request_body");
    }

    const countsResult = await input.client.query(accessReviewCountsSql, [
      input.tenantUuid,
      workerPrivilegedReviewPermissions
    ]);
    const sessionResult = await input.client.query(accessReviewSessionsSql, [
      input.tenantUuid,
      input.tenantExternalKey
    ]);
    const userResult = await input.client.query(accessReviewUsersSql, [input.tenantUuid]);
    const invitationResult = await input.client.query(accessReviewExpiredInvitationsSql, [
      input.tenantUuid,
      nowIso
    ]);
    const rolePermissionResult = await input.client.query(accessReviewPrivilegedRolePermissionsSql, [
      input.tenantUuid,
      workerPrivilegedReviewPermissions
    ]);
    const sessions = sessionResult.rows.map((row) =>
      dependencies.enterpriseSessionFromRow(row, input.tenantExternalKey)
    );
    const review = await buildWorkerAccessReview({
      authority: input.authority,
      counts: accessReviewCountsFromRow(countsResult.rows[0]),
      expiredInvitationRows: invitationResult.rows,
      now: input.now,
      periodEnd,
      periodStart,
      privilegedRolePermissionRows: rolePermissionResult.rows,
      sessions,
      tenantExternalKey: input.tenantExternalKey,
      userRows: userResult.rows
    });
    const insertResult = await input.client.query(accessReviewInsertSql, [
      await dependencies.tenantExternalKeyToUuid("enterprise_access_review", review.id),
      input.tenantUuid,
      input.authority.userUuid,
      review.id,
      review.periodStart,
      review.periodEnd,
      review.reviewerName,
      review.reviewerRoles,
      review.totalStaffAccounts,
      review.totalStudentAccounts,
      review.activeSessions,
      review.privilegedAccounts,
      review.deprovisionedAccounts,
      review.findings,
      review.createdAt
    ]);

    assertAccessReviewPersisted({
      review,
      row: insertResult.rows[0]
    });
    await dependencies.appendAuditLogEntry({
      action: "access.review.created",
      authority: input.authority,
      client: input.client,
      createdAt: input.now,
      entityId: review.id,
      entityType: "enterprise",
      metadata: accessReviewCreatedAuditMetadata(review),
      request: input.request,
      requestId: input.requestId,
      tenantExternalKey: input.tenantExternalKey,
      tenantUuid: input.tenantUuid
    });

    return review;
  }

  async function completeAccessReviewInTransaction(input: {
    authority: WorkerSessionAuthority;
    client: PostgresClientLike;
    now: Date;
    request: Request;
    requestBody: WorkerAccessReviewCompletionInput;
    requestId: string;
    reviewId: string;
    tenantExternalKey: string;
    tenantUuid: string;
  }): Promise<WorkerAccessReview> {
    const existingResult = await input.client.query(accessReviewForCompletionForUpdateSql, [
      input.tenantUuid,
      input.reviewId
    ]);
    const existingReview = existingResult.rows[0]
      ? workerAccessReviewFromRow({
          row: existingResult.rows[0],
          tenantExternalKey: input.tenantExternalKey
        })
      : undefined;

    if (!existingReview) {
      throw dependencies.createAuthorizationError(404, "access_review_not_found");
    }

    const nextFindings = accessReviewFindingsWithResolvedIds({
      resolvedFindingIds: new Set(input.requestBody.resolvedFindingIds ?? []),
      review: existingReview
    });

    assertWorkerAccessReviewCompletionAllowed({
      completionNote: input.requestBody.completionNote,
      nextFindings,
      now: input.now,
      review: existingReview
    });

    const completedAt = input.now.toISOString();
    const resolvedFindingCount = nextFindings.filter((finding) => finding.status === "resolved").length;
    const updateResult = await input.client.query(accessReviewCompleteSql, [
      input.tenantUuid,
      input.reviewId,
      nextFindings,
      resolvedFindingCount,
      input.requestBody.completionNote,
      completedAt
    ]);
    const completedReview = updateResult.rows[0]
      ? workerAccessReviewFromRow({
          row: {
            ...updateResult.rows[0],
            reviewer_external_key: existingReview.reviewerId
          },
          tenantExternalKey: input.tenantExternalKey
        })
      : undefined;
    const persistedReview = assertAccessReviewCompletionPersisted({
      completedAt,
      completionNote: input.requestBody.completionNote,
      resolvedFindingCount,
      review: completedReview,
      reviewId: input.reviewId
    });

    await dependencies.appendAuditLogEntry({
      action: "access.review.completed",
      authority: input.authority,
      client: input.client,
      createdAt: input.now,
      entityId: persistedReview.id,
      entityType: "enterprise",
      metadata: accessReviewCompletedAuditMetadata({
        completionNote: input.requestBody.completionNote,
        nextFindings
      }),
      request: input.request,
      requestId: input.requestId,
      tenantExternalKey: input.tenantExternalKey,
      tenantUuid: input.tenantUuid
    });

    return persistedReview;
  }

  async function createAccessReviewInPostgres(input: {
    audience: string;
    config: Config;
    connectionString: string;
    createPostgresClient(connectionString: string): PostgresClientLike;
    now: Date;
    request: Request;
    requestBody: WorkerAccessReviewCreationInput;
    requestId: string;
    tenantExternalKey: string;
  }): Promise<WorkerAccessReview> {
    const sessionProof = dependencies.requiredSessionProof(input.request);
    const tenantUuid = await dependencies.tenantExternalKeyToUuid(
      "enterprise_tenant",
      input.tenantExternalKey
    );

    return withWorkerPostgresTransaction({
      serviceName: dependencies.serviceName,
      clientEndError: "access_review_creation_write_model_client_end_failed",
      connectionString: input.connectionString,
      createPostgresClient: input.createPostgresClient,
      rollbackError: "access_review_creation_write_model_rollback_failed",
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

        return createAccessReviewInTransaction({
          authority,
          client,
          now: input.now,
          request: input.request,
          requestBody: input.requestBody,
          requestId: input.requestId,
          tenantExternalKey: input.tenantExternalKey,
          tenantUuid
        });
      }
    });
  }

  async function completeAccessReviewInPostgres(input: {
    audience: string;
    config: Config;
    connectionString: string;
    createPostgresClient(connectionString: string): PostgresClientLike;
    now: Date;
    request: Request;
    requestBody: WorkerAccessReviewCompletionInput;
    requestId: string;
    reviewId: string;
    tenantExternalKey: string;
  }): Promise<WorkerAccessReview> {
    const sessionProof = dependencies.requiredSessionProof(input.request);
    const tenantUuid = await dependencies.tenantExternalKeyToUuid(
      "enterprise_tenant",
      input.tenantExternalKey
    );

    return withWorkerPostgresTransaction({
      serviceName: dependencies.serviceName,
      clientEndError: "access_review_completion_write_model_client_end_failed",
      connectionString: input.connectionString,
      createPostgresClient: input.createPostgresClient,
      rollbackError: "access_review_completion_write_model_rollback_failed",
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

        return completeAccessReviewInTransaction({
          authority,
          client,
          now: input.now,
          request: input.request,
          requestBody: input.requestBody,
          requestId: input.requestId,
          reviewId: input.reviewId,
          tenantExternalKey: input.tenantExternalKey,
          tenantUuid
        });
      }
    });
  }

  async function hardenAccessReviewReadinessInPostgres(input: {
    audience: string;
    config: Config;
    connectionString: string;
    createPostgresClient(connectionString: string): PostgresClientLike;
    now: Date;
    request: Request;
    requestBody: WorkerAccessReviewHardeningInput;
    requestId: string;
    tenantExternalKey: string;
  }): Promise<
    EvidencePackets & {
      completedReview: boolean;
      createdReview: boolean;
      review: WorkerAccessReview;
    }
  > {
    const sessionProof = dependencies.requiredSessionProof(input.request);
    const tenantUuid = await dependencies.tenantExternalKeyToUuid(
      "enterprise_tenant",
      input.tenantExternalKey
    );

    return withWorkerPostgresTransaction({
      serviceName: dependencies.serviceName,
      clientEndError: "access_review_hardening_write_model_client_end_failed",
      connectionString: input.connectionString,
      createPostgresClient: input.createPostgresClient,
      rollbackError: "access_review_hardening_write_model_rollback_failed",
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

        const candidateResult = await client.query(accessReviewReadinessCandidateForUpdateSql, [
          tenantUuid
        ]);
        const candidateReview = candidateResult.rows[0]
          ? workerAccessReviewFromRow({
              row: candidateResult.rows[0],
              tenantExternalKey: input.tenantExternalKey
            })
          : undefined;
        let review = candidateReview;
        let createdReview = false;
        let completedReview = false;

        if (!review) {
          review = await createAccessReviewInTransaction({
            authority,
            client,
            now: input.now,
            request: input.request,
            requestBody: {
              ...(input.requestBody.periodEnd ? { periodEnd: input.requestBody.periodEnd } : {}),
              ...(input.requestBody.periodStart ? { periodStart: input.requestBody.periodStart } : {})
            },
            requestId: input.requestId,
            tenantExternalKey: input.tenantExternalKey,
            tenantUuid
          });
          createdReview = true;
        }

        if (review.status === "open") {
          review = await completeAccessReviewInTransaction({
            authority,
            client,
            now: input.now,
            request: input.request,
            requestBody: accessReviewReadinessCompletionInput({
              authority,
              requestBody: input.requestBody,
              review
            }),
            requestId: input.requestId,
            reviewId: review.id,
            tenantExternalKey: input.tenantExternalKey,
            tenantUuid
          });
          completedReview = true;
        }

        const evidencePackets = await dependencies.readPolicyReadinessEvidencePackets({
          authority,
          client,
          tenantExternalKey: input.tenantExternalKey,
          tenantUuid
        });

        return {
          ...evidencePackets,
          completedReview,
          createdReview,
          review
        };
      }
    });
  }

  return {
    completeAccessReviewInPostgres,
    createAccessReviewInPostgres,
    hardenAccessReviewReadinessInPostgres
  };
}
