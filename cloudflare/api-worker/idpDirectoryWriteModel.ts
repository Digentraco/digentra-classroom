import type { QueryResultRow } from "pg";
import { isRecord, isoTimestamp, nonEmptyString, workerPathParamPattern } from "./requestPrimitives";
import { sha256Hex, timingSafeTokenMatch } from "./cryptoPrimitives";
import { assertNoOutboxSecretFields } from "./aiOutboxEventPrimitives";
import { decryptWorkerSecret, encryptWorkerSecret, requiredWorkerSecretEnv } from "./secretPrimitives";
import {
  verifyWorkerIdpDirectoryWebhookSignature,
  workerIdpDirectoryWebhookReplayKey
} from "./webhookPrimitives";
import type { PostgresClientLike } from "./postgresTransaction";
import { withWorkerPostgresTransaction } from "./postgresTransaction";
import type { WorkerRetryIdpDirectoryEventInput } from "./idpDirectoryEventPrimitives";
import type { WorkerAppRateLimitConfig } from "./appRateLimit";
import type { WorkerSsoClaimMappingLike } from "./ssoClaimEvaluationPrimitives";

export type { WorkerRetryIdpDirectoryEventInput } from "./idpDirectoryEventPrimitives";

/**
 * Slice S23 (`idpDirectoryWriteModel.ts`), the second slice of Wave 5,
 * extracts six functions spanning IdP directory sync jobs, sync runs,
 * webhook-triggered syncs (with replay defense), event retries, and a
 * readiness-hardening dry-run/apply pair, because -- like Slice S22 --
 * five of the six share a large exclusive orchestration helper
 * (`runWorkerIdpDirectorySyncInTransaction` and its own private
 * "prepare/apply" sub-helpers), and the plan groups all six under one
 * module.
 *
 * Two extraction hazards were found and confirmed by
 * `scripts/dev/verify-extraction-range.py` across 75 declarations in 5
 * non-contiguous ranges before any code was deleted:
 *
 * 1. `runIdpDirectoryWebhookInPostgres` is the first write-model function
 *    in this whole project extracted with **webhook signature
 *    authentication** instead of `authorizeWorkerSessionForRoute` --
 *    matching the AGENTS.md "Webhook Replay Defense" contract:
 *    `verifyWorkerIdpDirectoryWebhookSignature` and
 *    `workerIdpDirectoryWebhookReplayKey` are imported directly from the
 *    already-extracted `webhookPrimitives.ts` (the Slice S17/S20/S21
 *    precedent for already-extracted primitives), and the replay key is
 *    looked up via the exclusive `idpDirectoryWebhookEventByReplayKeyForUpdateSql`
 *    before any new event is queued, so a replayed webhook call is a
 *    read-only no-op (asserted by the "idp.directory_event.replay_ignored"
 *    audit action) rather than a duplicate sync.
 * 2. `workerIdpDirectoryAdapterFromProviderName` and two shared roster-
 *    domain utilities (`nextWorkerRosterSyncRunAt`, `canonicalWorkerJson`
 *    -- both already injected into Slice S22's `rosterOperationsWriteModel.ts`)
 *    are physically embedded inside the otherwise-exclusive satellite
 *    cluster: `workerIdpDirectoryAdapterFromProviderName`'s own
 *    definition sits just *before* the cluster's first grep hit (used by
 *    every one of its 5 non-definition call sites, all inside this
 *    module's scope, so it moved despite its position), while
 *    `nextWorkerRosterSyncRunAt` and `canonicalWorkerJson` sit *inside*
 *    the cluster but are shared with a still-inline "adoption/renewal
 *    readiness" hardening flow (confirmed by a full-file usage count
 *    showing a caller outside both target ranges for each) and stay
 *    injected -- the same "shared/exclusive function embedded
 *    mid-cluster" hazard as Slices S20 and S22, just discovered on both
 *    sides of the boundary (one function moving despite living outside
 *    the naive range, two staying despite living inside it) in the same
 *    slice.
 *
 * The remaining dependency surface is unusually wide because
 * `runWorkerIdpDirectorySyncInTransaction` and
 * `hardenIdpDirectoryReadinessInPostgres` (the far "satellite" function,
 * ~26,000 lines away from the main cluster) both cut across the SSO
 * claims-evaluation domain (`resolveWorkerSsoClaimMappingOrganizationUnit`,
 * `buildWorkerSsoClaimsEvaluation`, `readWorkerSsoClaimMappingsForEvaluation`,
 * `tenantSecurityPolicyFromRow`, `workerSsoConfigurationOrDefault`,
 * `resolveWorkerSsoReadinessOrganizationUnit`), the user-deprovisioning/
 * session-revocation domain (`userDeprovisionUpdateSql`,
 * `userDeprovisionSessionsRevokeSql`, `enterpriseSessionFromRow`), the
 * roster-creation primitives already injected into Slice S22
 * (`userRolesInsertSql`, `userRoleFromRow`, `usageReportPlanUsageSql`,
 * `planUsageFromRow`, `usageOperationalRecordRowFromQueryRow`), the
 * invitation seat-capacity check (`assertWorkerInvitationSeatCapacity`),
 * and the universal policy-readiness evidence helper
 * (`readPolicyReadinessEvidencePacketsInTransaction`, already shared by
 * 19 other call sites) -- all confirmed shared by full-file usage counts
 * and stay injected rather than moved.
 */

const idpDirectorySyncJobForUpdateSql = `
SELECT records.external_key, records.record_type, records.status, records.title,
  records.payload, records.payload_sha256, records.payload_integrity_version, records.updated_at
FROM enterprise_operational_records records
WHERE records.tenant_id = $1
  AND records.record_type = 'idp_directory_sync_job'
  AND records.external_key = $2
  AND records.deleted_at IS NULL
FOR UPDATE OF records
`;
const idpDirectoryEventForUpdateSql = `
SELECT records.external_key, records.record_type, records.status, records.title,
  records.payload, records.payload_sha256, records.payload_integrity_version, records.updated_at
FROM enterprise_operational_records records
WHERE records.tenant_id = $1
  AND records.record_type = 'idp_directory_event'
  AND records.external_key = $2
  AND records.deleted_at IS NULL
FOR UPDATE OF records
`;
const idpDirectorySyncRunForUpdateSql = `
SELECT records.external_key, records.record_type, records.status, records.title,
  records.payload, records.payload_sha256, records.payload_integrity_version, records.updated_at
FROM enterprise_operational_records records
WHERE records.tenant_id = $1
  AND records.record_type = 'idp_directory_sync_run'
  AND records.external_key = $2
  AND records.deleted_at IS NULL
FOR UPDATE OF records
`;
const idpDirectoryWebhookEventByReplayKeyForUpdateSql = `
SELECT records.external_key, records.record_type, records.status, records.title,
  records.payload, records.payload_sha256, records.payload_integrity_version, records.updated_at
FROM enterprise_operational_records records
WHERE records.tenant_id = $1
  AND records.record_type = 'idp_directory_event'
  AND records.payload->>'jobId' = $2
  AND records.payload->>'trigger' = 'webhook'
  AND records.payload->>'webhookReplayKey' = $3
  AND records.deleted_at IS NULL
ORDER BY records.updated_at DESC, records.external_key ASC
LIMIT 1
FOR UPDATE OF records
`;
const idpDirectoryWebhookSecretForUpdateSql = `
SELECT encrypted_secret, secret_sha256, encryption_version
FROM enterprise_idp_directory_webhook_secrets
WHERE tenant_id = $1
  AND job_external_key = $2
  AND status = 'active'
  AND revoked_at IS NULL
FOR UPDATE
`;
const idpDirectoryWebhookSecretUpsertSql = `
INSERT INTO enterprise_idp_directory_webhook_secrets (
  id,
  tenant_id,
  job_external_key,
  status,
  encrypted_secret,
  secret_sha256,
  encryption_version,
  rotated_at,
  created_at,
  updated_at
) VALUES (
  $1::uuid,
  $2::uuid,
  $3,
  'active',
  $4,
  $5,
  1,
  $6::timestamptz,
  $6::timestamptz,
  $6::timestamptz
)
ON CONFLICT (tenant_id, job_external_key)
DO UPDATE SET
  status = 'active',
  encrypted_secret = EXCLUDED.encrypted_secret,
  secret_sha256 = EXCLUDED.secret_sha256,
  encryption_version = 1,
  rotated_at = EXCLUDED.rotated_at,
  revoked_at = NULL,
  updated_at = EXCLUDED.updated_at
RETURNING id::text AS id
`;
const idpDirectoryHardeningStaffForUpdateSql = `
SELECT users.id::text AS user_uuid,
  users.external_key,
  users.email::text AS email,
  users.name,
  users.status,
  organization_units.external_key AS organization_unit_external_key
FROM enterprise_users users
LEFT JOIN enterprise_user_roles roles
  ON roles.user_id = users.id
  AND roles.tenant_id = users.tenant_id
  AND roles.role = 'teacher'
LEFT JOIN enterprise_organization_units organization_units
  ON organization_units.id = users.organization_unit_id
  AND organization_units.tenant_id = users.tenant_id
  AND organization_units.deleted_at IS NULL
WHERE users.tenant_id = $1
  AND users.user_type = 'staff'
  AND users.deleted_at IS NULL
  AND users.status IN ('active', 'invited')
  AND roles.role IS NOT NULL
ORDER BY users.created_at ASC, users.external_key ASC
LIMIT 25
FOR UPDATE OF users
`;
const idpDirectorySyncStaffForUpdateSql = `
SELECT users.id::text AS user_uuid,
  users.external_key,
  users.email::text AS email,
  users.name,
  users.status,
  users.metadata,
  users.created_at,
  organization_units.id::text AS organization_unit_uuid,
  organization_units.external_key AS organization_unit_external_key,
  COALESCE(array_agg(roles.role ORDER BY roles.role) FILTER (WHERE roles.role IS NOT NULL), '{}') AS roles
FROM enterprise_users users
LEFT JOIN enterprise_organization_units organization_units
  ON organization_units.id = users.organization_unit_id
  AND organization_units.tenant_id = users.tenant_id
  AND organization_units.deleted_at IS NULL
LEFT JOIN enterprise_user_roles roles
  ON roles.user_id = users.id
  AND roles.tenant_id = users.tenant_id
WHERE users.tenant_id = $1
  AND users.user_type = 'staff'
  AND users.deleted_at IS NULL
GROUP BY users.id, organization_units.id
ORDER BY users.created_at ASC, users.external_key ASC
FOR UPDATE OF users
`;
const idpDirectorySyncActiveSessionsForUpdateSql = `
SELECT sessions.external_key, $2::text AS tenant_external_key,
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
  AND users.external_key = ANY($3::text[])
  AND sessions.status = 'active'
  AND sessions.revoked_at IS NULL
FOR UPDATE OF sessions
`;
const idpDirectorySyncStaffUpsertSql = `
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

export type WorkerAuditAuthority = Pick<
  WorkerSessionAuthority,
  "organizationUnitId" | "organizationUnitName" | "roles" | "userExternalKey" | "userName"
> & {
  externalKey?: string;
  expiresAt?: string;
  userUuid?: string;
};

export type OperationalRecordDigestRow = QueryResultRow & {
  external_key: string;
  payload: unknown;
  payload_integrity_version: string | null;
  payload_sha256: string | null;
  record_type: string | null;
};

export type IdpDirectoryReadinessRow = OperationalRecordDigestRow & {
  status: string | null;
  title: string | null;
  updated_at: Date | string | null;
};

export type WorkerSsoClaimMappingOrganizationUnit = {
  id: string;
  name: string;
  status: string;
  uuid: string;
};

const idpDirectoryReadinessRecordTypes = [
  "idp_directory_sync_job",
  "idp_directory_sync_run",
  "idp_directory_event"
] as const;

function booleanValue(value: unknown, fallback: boolean): boolean {
  return typeof value === "boolean" ? value : fallback;
}

export type EnterpriseRole =
  | "owner"
  | "school_admin"
  | "curriculum_lead"
  | "teacher"
  | "student"
  | "reviewer";

export type TemplateVisibility = "private" | "school" | "district";

export type TenantSecurityPolicy = {
  allowStudentSelfAccess: boolean;
  allowedEmailDomains: string[];
  dataRetentionDays: number;
  defaultTemplateVisibility: TemplateVisibility;
  legalHoldEnabled: boolean;
  legalHoldReason?: string;
  legalHoldUpdatedAt?: string;
  legalHoldUpdatedByName?: string;
  requireApprovalBeforeSharing: boolean;
  updatedAt?: string;
};

export type WorkerSsoClaimValue = string | string[] | boolean | number;

export type WorkerIdpDirectoryAdapter =
  | "generic_scim"
  | "google_workspace"
  | "microsoft_entra"
  | "okta_scim";

export type WorkerIdpDirectoryUserRow = {
  claims?: Record<string, WorkerSsoClaimValue>;
  email: string;
  externalId?: string;
  groups: string[];
  name?: string;
  organizationUnitId?: string;
  status: "active" | "suspended" | "deleted";
};

export type IdpDirectorySyncMode = "dry_run" | "apply";

export type WorkerRunIdpDirectorySyncInput = {
  adapter?: WorkerIdpDirectoryAdapter;
  deprovisionMissingUsers?: boolean;
  jobId?: string;
  mode: IdpDirectorySyncMode;
  providerName: string;
  trigger?: "manual" | "scheduled" | "webhook";
  users: WorkerIdpDirectoryUserRow[];
};

export type WorkerRosterSyncFrequency = "manual" | "hourly" | "daily" | "weekly";

export type WorkerIdpDirectorySyncJobStatus = "scheduled" | "paused" | "running" | "needs_attention";

export type WorkerUpsertIdpDirectorySyncJobInput = {
  adapter?: WorkerIdpDirectoryAdapter;
  deprovisionMissingUsers?: boolean;
  enabled: boolean;
  frequency: WorkerRosterSyncFrequency;
  id?: string;
  mode: IdpDirectorySyncMode;
  nextRunAt?: string;
  providerName: string;
  sampleUsers: WorkerIdpDirectoryUserRow[];
  webhookEnabled?: boolean;
  webhookSecret?: string;
};

export type WorkerRunIdpDirectorySyncJobInput = {
  jobId: string;
  trigger?: "manual" | "scheduled";
};

export type WorkerRunIdpDirectoryWebhookInput = {
  deprovisionMissingUsers?: boolean;
  jobId: string;
  signature: string;
  timestamp: string;
  users: WorkerIdpDirectoryUserRow[];
};

export type IdpDirectorySyncRunStatus = "completed" | "blocked" | "failed";

export type IdpDirectoryEventStatus =
  | "queued"
  | "processing"
  | "completed"
  | "retrying"
  | "dead_letter";

export type WorkerIdentityProviderDirectorySyncJob = {
  adapter: WorkerIdpDirectoryAdapter;
  deprovisionMissingUsers: boolean;
  enabled: boolean;
  frequency: WorkerRosterSyncFrequency;
  id: string;
  lastRunAt?: string;
  lastRunStatus?: IdpDirectorySyncRunStatus;
  mode: IdpDirectorySyncMode;
  nextRunAt?: string;
  providerName: string;
  sampleUsers: WorkerIdpDirectoryUserRow[];
  status: WorkerIdpDirectorySyncJobStatus;
  tenantId: string;
  updatedAt: string;
  webhookEnabled: boolean;
  webhookSecretConfigured: boolean;
};

export type WorkerIdentityProviderDirectoryEvent = {
  adapter: WorkerIdpDirectoryAdapter;
  attempts: number;
  completedAt?: string;
  createdAt: string;
  deadLetteredAt?: string;
  deprovisionMissingUsers: boolean;
  id: string;
  jobId: string;
  lastError?: string;
  maxAttempts: number;
  mode: IdpDirectorySyncMode;
  nextAttemptAt?: string;
  payloadHash: string;
  providerName: string;
  status: IdpDirectoryEventStatus;
  syncRunId?: string;
  tenantId: string;
  trigger: "manual" | "scheduled" | "webhook";
  updatedAt: string;
  userCount: number;
  users: WorkerIdpDirectoryUserRow[];
  webhookReplayKey?: string;
  webhookTimestamp?: string;
};

export type WorkerIdentityProviderDirectorySyncRun = {
  appliedAt?: string;
  createdAt: string;
  id: string;
  issues: Record<string, unknown>[];
  jobId?: string;
  mode: IdpDirectorySyncMode;
  providerName: string;
  requestedById: string;
  requestedByName: string;
  status: IdpDirectorySyncRunStatus;
  summary: {
    errors: number;
    sessionsToRevoke: number;
    skipped: number;
    staffToCreate: number;
    staffToDeprovision: number;
    staffToUpdate: number;
    usersSeen: number;
    warnings: number;
  };
  tenantId: string;
  trigger: "manual" | "scheduled" | "webhook";
};

export type EnterpriseIdpDirectoryReadinessStatus = "ready" | "needs_attention" | "blocked";

export type EnterpriseIdpDirectoryReadinessSummary = {
  blockedRuns: number;
  completedRuns: number;
  deadLetterEvents: number;
  enabledJobs: number;
  evidence: string[];
  generatedAt: string;
  jobsTotal: number;
  latestRunAt?: string;
  latestRunStatus?: IdpDirectorySyncRunStatus;
  queuedEvents: number;
  recommendedActions: string[];
  retryingEvents: number;
  status: EnterpriseIdpDirectoryReadinessStatus;
  syncRunsTotal: number;
  tenantId: string;
  webhookConfigured: boolean;
};

export type WorkerHardenIdpDirectoryReadinessInput = {
  adminGroup?: string;
  adapter?: WorkerIdpDirectoryAdapter;
  organizationUnitId?: string;
  providerName?: string;
  staffEmailDomain?: string;
};

export type WorkerHardenIdpDirectoryReadinessResult = {
  applyRun?: WorkerIdentityProviderDirectorySyncRun;
  dryRun: WorkerIdentityProviderDirectorySyncRun;
  idpDirectoryReadiness: EnterpriseIdpDirectoryReadinessSummary;
  procurementReadiness: Record<string, unknown>;
};

export type EnterpriseSession = {
  createdAt: string;
  deviceName: string;
  deviceTrustAttestedAt?: string;
  deviceTrustLevel?: string;
  expiresAt: string;
  id: string;
  ipAddress: string;
  lastSeenAt: string;
  reauthRequiredAt?: string;
  revokedAt?: string;
  roles: EnterpriseRole[];
  status: string;
  tenantId: string;
  userEmail?: string;
  userId: string;
  userName: string;
};

export type EnterpriseSessionRow = QueryResultRow & {
  created_at: Date | string | null;
  device_name: string | null;
  device_trust_attested_at: Date | string | null;
  device_trust_level: string | null;
  expires_at: Date | string | null;
  external_key: string | null;
  ip_address: string | null;
  last_seen_at: Date | string | null;
  metadata: unknown;
  revoked_at: Date | string | null;
  roles: unknown;
  status: string | null;
  tenant_external_key: string | null;
  user_email: string | null;
  user_external_key: string | null;
  user_name: string | null;
};

export type WorkerOperationalRecordWrite = {
  completedAt?: string | null;
  dueAt?: string | null;
  externalKey: string;
  occurredAt?: string | null;
  organizationUnitUuid?: string | null;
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

export type WorkerPlanUsageSnapshot = {
  organizationUsage: {
    organizationUnitId: string;
    organizationUnitName: string;
    teacherSeatsUsed: number;
    teacherSeatLimit: number;
    studentsUsed: number;
    studentLimit: number;
  }[];
  studentLimit: number;
  studentsUsed: number;
  teacherSeatLimit: number;
  teacherSeatsUsed: number;
};

export type UsageOperationalRecordRow = OperationalRecordDigestRow & {
  severity: string | null;
  status: string | null;
  title: string | null;
  updated_at: Date | string | null;
};

const enterpriseRoles = new Set<EnterpriseRole>([
  "owner",
  "school_admin",
  "curriculum_lead",
  "teacher",
  "student",
  "reviewer"
]);

const workerSsoEmailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const idpDirectorySyncRunStatuses = new Set<IdpDirectorySyncRunStatus>([
  "completed",
  "blocked",
  "failed"
]);

const workerIdpDirectorySyncJobStatuses = new Set<WorkerIdpDirectorySyncJobStatus>([
  "scheduled",
  "paused",
  "running",
  "needs_attention"
]);

const idpDirectoryEventStatuses = new Set<IdpDirectoryEventStatus>([
  "queued",
  "processing",
  "completed",
  "retrying",
  "dead_letter"
]);

export type RosterOperationsPlanUsageDependency = {
  planUsageFromRow(row: UsageOperationalRecordRow, tenantExternalKey: string): Promise<WorkerPlanUsageSnapshot>;
};

export type WorkerSsoConfiguration = {
  provider: string;
  [key: string]: unknown;
};

export type WorkerSsoClaimsEvaluationResult = {
  allowed: boolean;
  assignedRoles: EnterpriseRole[];
  blockReason?: string;
  organizationUnitId?: string;
};

export type IdpDirectoryWriteModelDependencies<Config> = {
  appendAuditLogEntry(input: {
    action: string;
    authority: WorkerAuditAuthority;
    client: PostgresClientLike;
    createdAt: Date;
    entityId: string;
    entityType: string;
    metadata: Record<string, unknown>;
    request: Request;
    requestId: string;
    tenantExternalKey: string;
    tenantUuid: string;
  }): Promise<unknown>;
  assertWorkerInvitationSeatCapacity(input: {
    additionalSeats: number;
    planUsage: WorkerPlanUsageSnapshot;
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
  buildIdpDirectoryReadinessSummaryFromPostgres(input: {
    rows: QueryResultRow[];
    tenantExternalKey: string;
  }): Promise<EnterpriseIdpDirectoryReadinessSummary>;
  buildWorkerSsoClaimsEvaluation(input: {
    mappings: WorkerSsoClaimMappingLike[];
    policy: TenantSecurityPolicy;
    requestBody: {
      claims: Record<string, WorkerSsoClaimValue>;
      email: string;
    };
    tenantExternalKey: string;
  }): WorkerSsoClaimsEvaluationResult;
  canonicalWorkerJson(value: unknown): string;
  createAuthorizationError(status: 400 | 401 | 403 | 404 | 409 | 429 | 503, code: string): Error;
  enforceRateLimit(input: {
    client: PostgresClientLike;
    config: WorkerAppRateLimitConfig;
    now: Date;
    operation: "idp-directory-webhook";
    request: Request;
    tenantExternalKey: string;
  }): Promise<void>;
  enterpriseSessionFromRow(row: EnterpriseSessionRow, tenantExternalKey: string): EnterpriseSession;
  nextWorkerRosterSyncRunAt(frequency: WorkerRosterSyncFrequency, from: Date): string | undefined;
  planUsageFromRow(row: UsageOperationalRecordRow, tenantExternalKey: string): Promise<WorkerPlanUsageSnapshot>;
  readPolicyReadinessEvidencePacketsInTransaction(input: {
    authority: WorkerAuditAuthority;
    client: PostgresClientLike;
    tenantExternalKey: string;
    tenantUuid: string;
  }): Promise<{ procurementReadiness: Record<string, unknown> }>;
  readWorkerSsoClaimMappingsForEvaluation(input: {
    client: PostgresClientLike;
    tenantExternalKey: string;
    tenantUuid: string;
  }): Promise<WorkerSsoClaimMappingLike[]>;
  requiredSessionProof(request: Request): string;
  resolveWorkerSsoClaimMappingOrganizationUnit(input: {
    client: PostgresClientLike;
    organizationUnitId: string;
    tenantUuid: string;
  }): Promise<{ id: string; uuid: string } | undefined>;
  resolveWorkerSsoReadinessOrganizationUnit(input: {
    client: PostgresClientLike;
    organizationUnitId?: string;
    tenantUuid: string;
  }): Promise<WorkerSsoClaimMappingOrganizationUnit | undefined>;
  idpDirectoryPayloadFromRow(row: IdpDirectoryReadinessRow): Promise<Record<string, unknown>>;
  idpDirectoryReadinessRowFromQueryRow(row: QueryResultRow): IdpDirectoryReadinessRow;
  normalizeWorkerStaffRoles(roles: EnterpriseRole[], allowStudent: boolean): EnterpriseRole[];
  requiredIsoTimestamp(value: unknown, context: string): string;
  serviceName: string;
  timestampMs(value: unknown): number | undefined;
  workerIdpDirectoryAdapter(value: unknown): WorkerIdpDirectoryAdapter | undefined;
  workerIdpDirectoryRequiredProviderName(value: unknown): string;
  workerIdpDirectorySyncMode(value: unknown): IdpDirectorySyncMode;
  workerIdpDirectoryUserRow(value: unknown): WorkerIdpDirectoryUserRow;
  workerRosterSyncFrequency(value: unknown): WorkerRosterSyncFrequency;
  ssoConfigurationForUpdateSql: string;
  stringArrayFromPg(value: unknown): string[];
  tenantExternalKeyToUuid(scope: string, externalKey: string | undefined): Promise<string>;
  tenantSecurityPolicyFromRow(row: QueryResultRow): TenantSecurityPolicy;
  idpDirectoryReadinessSql: string;
  upsertOperationalRecord(input: {
    client: PostgresClientLike;
    organizationUnitUuid?: string | null;
    record: WorkerOperationalRecordWrite;
    tenantUuid: string;
  }): Promise<unknown>;
  usageOperationalRecordRowFromQueryRow(row: QueryResultRow, fallbackRecordType: string): UsageOperationalRecordRow;
  usageReportPlanUsageSql: string;
  userDeprovisionSessionsRevokeSql: string;
  userDeprovisionUpdateSql: string;
  userRoleFromRow(row: QueryResultRow): EnterpriseRole;
  userRolesDeleteSql: string;
  userRolesInsertSql: string;
  workerSsoConfigurationOrDefault(row: QueryResultRow): WorkerSsoConfiguration;
};

export function createIdpDirectoryWriteModel<Config>(
  dependencies: IdpDirectoryWriteModelDependencies<Config>
): {
  hardenIdpDirectoryReadinessInPostgres(input: {
    audience: string;
    config: Config;
    connectionString: string;
    createPostgresClient(connectionString: string): PostgresClientLike;
    now: Date;
    request: Request;
    requestBody: WorkerHardenIdpDirectoryReadinessInput;
    requestId: string;
    tenantExternalKey: string;
  }): Promise<WorkerHardenIdpDirectoryReadinessResult>;
  runIdpDirectoryEventRetryInPostgres(input: {
    audience: string;
    config: Config;
    connectionString: string;
    createPostgresClient(connectionString: string): PostgresClientLike;
    now: Date;
    request: Request;
    requestBody: WorkerRetryIdpDirectoryEventInput;
    requestId: string;
    tenantExternalKey: string;
  }): Promise<{
    event: WorkerIdentityProviderDirectoryEvent;
    job: WorkerIdentityProviderDirectorySyncJob;
    syncRun: WorkerIdentityProviderDirectorySyncRun;
  }>;
  runIdpDirectorySyncInPostgres(input: {
    audience: string;
    config: Config;
    connectionString: string;
    createPostgresClient(connectionString: string): PostgresClientLike;
    now: Date;
    request: Request;
    requestBody: WorkerRunIdpDirectorySyncInput;
    requestId: string;
    tenantExternalKey: string;
  }): Promise<WorkerIdentityProviderDirectorySyncRun>;
  runIdpDirectorySyncJobInPostgres(input: {
    audience: string;
    config: Config;
    connectionString: string;
    createPostgresClient(connectionString: string): PostgresClientLike;
    now: Date;
    request: Request;
    requestBody: WorkerRunIdpDirectorySyncJobInput;
    requestId: string;
    tenantExternalKey: string;
  }): Promise<{
    event: WorkerIdentityProviderDirectoryEvent;
    job: WorkerIdentityProviderDirectorySyncJob;
    syncRun: WorkerIdentityProviderDirectorySyncRun;
  }>;
  runIdpDirectoryWebhookInPostgres(input: {
    connectionString: string;
    createPostgresClient(connectionString: string): PostgresClientLike;
    now: Date;
    rateLimitConfig: WorkerAppRateLimitConfig;
    request: Request;
    requestBody: WorkerRunIdpDirectoryWebhookInput;
    requestId: string;
    tenantExternalKey: string;
    webhookSecretEncryptionKey?: string;
  }): Promise<{
    event: WorkerIdentityProviderDirectoryEvent;
    job: WorkerIdentityProviderDirectorySyncJob;
    replayed: boolean;
    syncRun: WorkerIdentityProviderDirectorySyncRun;
  }>;
  upsertIdpDirectorySyncJobInPostgres(input: {
    audience: string;
    config: Config;
    connectionString: string;
    createPostgresClient(connectionString: string): PostgresClientLike;
    now: Date;
    request: Request;
    requestBody: WorkerUpsertIdpDirectorySyncJobInput;
    requestId: string;
    tenantExternalKey: string;
    webhookSecretEncryptionKey?: string;
  }): Promise<WorkerIdentityProviderDirectorySyncJob>;
} {
  function workerIdpDirectoryAdapterFromProviderName(
    providerName: string
  ): WorkerIdpDirectoryAdapter {
    const normalized = providerName.toLowerCase();

    if (normalized.includes("google")) {
      return "google_workspace";
    }

    if (
      normalized.includes("entra") ||
      normalized.includes("azure") ||
      normalized.includes("microsoft")
    ) {
      return "microsoft_entra";
    }

    if (normalized.includes("okta")) {
      return "okta_scim";
    }

    return "generic_scim";
  }

  function workerIdpDirectorySyncJobStatus(value: unknown): WorkerIdpDirectorySyncJobStatus {
    const candidate = nonEmptyString(value);

    if (candidate && workerIdpDirectorySyncJobStatuses.has(candidate as WorkerIdpDirectorySyncJobStatus)) {
      return candidate as WorkerIdpDirectorySyncJobStatus;
    }

    throw dependencies.createAuthorizationError(409, "idp_directory_sync_job_status_invalid");
  }

  function assertNoIdpDirectoryJobSecretPayloadFields(payload: Record<string, unknown>): void {
    if (
      Object.prototype.hasOwnProperty.call(payload, "webhookSecret") ||
      Object.prototype.hasOwnProperty.call(payload, "webhookSecretHash") ||
      Object.prototype.hasOwnProperty.call(payload, "webhookSecretPreview")
    ) {
      throw dependencies.createAuthorizationError(409, "idp_directory_sync_job_secret_payload_invalid");
    }
  }

  async function workerIdpDirectorySyncJobFromOperationalRow(input: {
    row: QueryResultRow;
    tenantExternalKey: string;
  }): Promise<WorkerIdentityProviderDirectorySyncJob> {
    const readinessRow = dependencies.idpDirectoryReadinessRowFromQueryRow(input.row);
    const payload = await dependencies.idpDirectoryPayloadFromRow(readinessRow);
    assertNoIdpDirectoryJobSecretPayloadFields(payload);

    const id = nonEmptyString(payload.id);
    const tenantId = nonEmptyString(payload.tenantId);
    const status = workerIdpDirectorySyncJobStatus(payload.status);
    const rowStatus = nonEmptyString(readinessRow.status);
    const nextRunAt = isoTimestamp(payload.nextRunAt);
    const lastRunAt = isoTimestamp(payload.lastRunAt);
    const lastRunStatus = nonEmptyString(payload.lastRunStatus);

    if (
      !id ||
      id !== readinessRow.external_key ||
      (tenantId && tenantId !== input.tenantExternalKey) ||
      (rowStatus && rowStatus !== status) ||
      (lastRunStatus !== undefined && !idpDirectorySyncRunStatuses.has(lastRunStatus as IdpDirectorySyncRunStatus))
    ) {
      throw dependencies.createAuthorizationError(409, "idp_directory_sync_job_authority_invalid");
    }

    return {
      adapter: dependencies.workerIdpDirectoryAdapter(payload.adapter) ??
        workerIdpDirectoryAdapterFromProviderName(nonEmptyString(payload.providerName) ?? ""),
      deprovisionMissingUsers: booleanValue(payload.deprovisionMissingUsers, false),
      enabled: booleanValue(payload.enabled, false),
      frequency: dependencies.workerRosterSyncFrequency(payload.frequency),
      id,
      ...(lastRunAt ? { lastRunAt } : {}),
      ...(lastRunStatus ? { lastRunStatus: lastRunStatus as IdpDirectorySyncRunStatus } : {}),
      mode: dependencies.workerIdpDirectorySyncMode(payload.mode),
      ...(nextRunAt ? { nextRunAt } : {}),
      providerName: dependencies.workerIdpDirectoryRequiredProviderName(payload.providerName),
      sampleUsers: snapshotLikeIdpDirectoryUsers(payload.sampleUsers),
      status,
      tenantId: input.tenantExternalKey,
      updatedAt: dependencies.requiredIsoTimestamp(payload.updatedAt, "idp_directory_sync_job_updated_at"),
      webhookEnabled: booleanValue(payload.webhookEnabled, false),
      webhookSecretConfigured: booleanValue(payload.webhookSecretConfigured, false)
    };
  }

  function workerIdpDirectoryEventStatus(value: unknown): IdpDirectoryEventStatus {
    const candidate = nonEmptyString(value);

    if (candidate && idpDirectoryEventStatuses.has(candidate as IdpDirectoryEventStatus)) {
      return candidate as IdpDirectoryEventStatus;
    }

    throw dependencies.createAuthorizationError(409, "idp_directory_event_status_invalid");
  }

  function workerIdpDirectoryEventTrigger(value: unknown): "manual" | "scheduled" | "webhook" {
    const candidate = nonEmptyString(value);

    if (candidate === "manual" || candidate === "scheduled" || candidate === "webhook") {
      return candidate;
    }

    throw dependencies.createAuthorizationError(409, "idp_directory_event_trigger_invalid");
  }

  function workerIdpDirectoryEventInteger(input: {
    max: number;
    min: number;
    name: string;
    value: unknown;
  }): number {
    if (
      typeof input.value !== "number" ||
      !Number.isSafeInteger(input.value) ||
      input.value < input.min ||
      input.value > input.max
    ) {
      throw dependencies.createAuthorizationError(409, `idp_directory_event_${input.name}_invalid`);
    }

    return input.value;
  }

  function assertWorkerIdpDirectoryTimestampOrder(input: {
    after: string;
    before: string;
    context: string;
  }): void {
    const beforeMs = dependencies.timestampMs(input.before);
    const afterMs = dependencies.timestampMs(input.after);

    if (beforeMs === undefined || afterMs === undefined || afterMs < beforeMs) {
      throw dependencies.createAuthorizationError(409, `idp_directory_event_${input.context}_invalid`);
    }
  }

  async function workerIdpDirectoryEventFromOperationalRow(input: {
    row: QueryResultRow;
    tenantExternalKey: string;
  }): Promise<WorkerIdentityProviderDirectoryEvent> {
    const readinessRow = dependencies.idpDirectoryReadinessRowFromQueryRow(input.row);
    const payload = await dependencies.idpDirectoryPayloadFromRow(readinessRow);
    const id = nonEmptyString(payload.id);
    const tenantId = nonEmptyString(payload.tenantId);
    const jobId = nonEmptyString(payload.jobId);
    const rowStatus = nonEmptyString(readinessRow.status);
    const status = workerIdpDirectoryEventStatus(payload.status);
    const attempts = workerIdpDirectoryEventInteger({
      max: 25,
      min: 0,
      name: "attempts",
      value: payload.attempts
    });
    const maxAttempts = workerIdpDirectoryEventInteger({
      max: 25,
      min: 1,
      name: "max_attempts",
      value: payload.maxAttempts
    });
    const createdAt = dependencies.requiredIsoTimestamp(payload.createdAt, "idp_directory_event_created_at");
    const updatedAt = dependencies.requiredIsoTimestamp(payload.updatedAt, "idp_directory_event_updated_at");
    const completedAt = isoTimestamp(payload.completedAt);
    const deadLetteredAt = isoTimestamp(payload.deadLetteredAt);
    const nextAttemptAt = isoTimestamp(payload.nextAttemptAt);
    const webhookTimestamp = isoTimestamp(payload.webhookTimestamp);
    const users = snapshotLikeIdpDirectoryUsers(payload.users);
    const userCount = workerIdpDirectoryEventInteger({
      max: users.length,
      min: users.length,
      name: "user_count",
      value: payload.userCount
    });
    const payloadHash = nonEmptyString(payload.payloadHash);
    const syncRunId = nonEmptyString(payload.syncRunId);
    const lastError = nonEmptyString(payload.lastError);

    if (
      readinessRow.record_type !== "idp_directory_event" ||
      !id ||
      !workerPathParamPattern.test(id) ||
      id !== readinessRow.external_key ||
      !jobId ||
      !workerPathParamPattern.test(jobId) ||
      (tenantId && tenantId !== input.tenantExternalKey) ||
      (rowStatus && rowStatus !== status) ||
      attempts > maxAttempts ||
      !payloadHash
    ) {
      throw dependencies.createAuthorizationError(409, "idp_directory_event_authority_invalid");
    }

    assertWorkerIdpDirectoryTimestampOrder({
      after: updatedAt,
      before: createdAt,
      context: "updated_at"
    });

    if (completedAt) {
      assertWorkerIdpDirectoryTimestampOrder({
        after: completedAt,
        before: createdAt,
        context: "completed_at"
      });
    }

    if (deadLetteredAt) {
      assertWorkerIdpDirectoryTimestampOrder({
        after: deadLetteredAt,
        before: createdAt,
        context: "dead_lettered_at"
      });
    }

    if (nextAttemptAt) {
      assertWorkerIdpDirectoryTimestampOrder({
        after: nextAttemptAt,
        before: createdAt,
        context: "next_attempt_at"
      });
    }

    if (
      (status === "completed" && (!completedAt || !syncRunId)) ||
      (status === "retrying" && (!lastError || !nextAttemptAt)) ||
      (status === "dead_letter" && (!lastError || !deadLetteredAt))
    ) {
      throw dependencies.createAuthorizationError(409, "idp_directory_event_lifecycle_invalid");
    }

    return {
      adapter: dependencies.workerIdpDirectoryAdapter(payload.adapter) ??
        workerIdpDirectoryAdapterFromProviderName(nonEmptyString(payload.providerName) ?? ""),
      attempts,
      ...(completedAt ? { completedAt } : {}),
      createdAt,
      ...(deadLetteredAt ? { deadLetteredAt } : {}),
      deprovisionMissingUsers: booleanValue(payload.deprovisionMissingUsers, false),
      id,
      jobId,
      ...(lastError ? { lastError } : {}),
      maxAttempts,
      mode: dependencies.workerIdpDirectorySyncMode(payload.mode),
      ...(nextAttemptAt ? { nextAttemptAt } : {}),
      payloadHash,
      providerName: dependencies.workerIdpDirectoryRequiredProviderName(payload.providerName),
      status,
      ...(syncRunId ? { syncRunId } : {}),
      tenantId: input.tenantExternalKey,
      trigger: workerIdpDirectoryEventTrigger(payload.trigger),
      updatedAt,
      userCount,
      users,
      ...(nonEmptyString(payload.webhookReplayKey) ? {
        webhookReplayKey: nonEmptyString(payload.webhookReplayKey)
      } : {}),
      ...(webhookTimestamp ? { webhookTimestamp } : {})
    };
  }

  function workerIdpDirectorySyncRunPayloadError(): Error {
    return dependencies.createAuthorizationError(409, "idp_directory_sync_run_authority_invalid");
  }

  function workerIdpDirectorySyncRunStatus(value: unknown): IdpDirectorySyncRunStatus {
    const candidate = nonEmptyString(value);

    if (candidate && idpDirectorySyncRunStatuses.has(candidate as IdpDirectorySyncRunStatus)) {
      return candidate as IdpDirectorySyncRunStatus;
    }

    throw workerIdpDirectorySyncRunPayloadError();
  }

  function workerIdpDirectorySyncRunSummary(value: unknown): WorkerIdentityProviderDirectorySyncRun["summary"] {
    if (!isRecord(value)) {
      throw workerIdpDirectorySyncRunPayloadError();
    }

    const bounded = (key: string): number => {
      const candidate = value[key];

      if (
        typeof candidate !== "number" ||
        !Number.isSafeInteger(candidate) ||
        candidate < 0 ||
        candidate > 1_000_000
      ) {
        throw workerIdpDirectorySyncRunPayloadError();
      }

      return candidate;
    };

    return {
      errors: bounded("errors"),
      sessionsToRevoke: bounded("sessionsToRevoke"),
      skipped: bounded("skipped"),
      staffToCreate: bounded("staffToCreate"),
      staffToDeprovision: bounded("staffToDeprovision"),
      staffToUpdate: bounded("staffToUpdate"),
      usersSeen: bounded("usersSeen"),
      warnings: bounded("warnings")
    };
  }

  async function workerIdpDirectorySyncRunFromOperationalRow(input: {
    row: QueryResultRow;
    tenantExternalKey: string;
  }): Promise<WorkerIdentityProviderDirectorySyncRun> {
    const readinessRow = dependencies.idpDirectoryReadinessRowFromQueryRow(input.row);
    const payload = await dependencies.idpDirectoryPayloadFromRow(readinessRow);
    const id = nonEmptyString(payload.id);
    const tenantId = nonEmptyString(payload.tenantId);
    const rowStatus = nonEmptyString(readinessRow.status);
    const status = workerIdpDirectorySyncRunStatus(payload.status);
    const createdAt = dependencies.requiredIsoTimestamp(payload.createdAt, "idp_directory_sync_run_created_at");
    const appliedAt = isoTimestamp(payload.appliedAt);
    const createdAtMs = dependencies.timestampMs(createdAt);
    const appliedAtMs = dependencies.timestampMs(appliedAt);
    const jobId = nonEmptyString(payload.jobId);
    const requestedById = nonEmptyString(payload.requestedById);
    const requestedByName = nonEmptyString(payload.requestedByName);
    const trigger = workerIdpDirectoryEventTrigger(payload.trigger ?? "manual");

    if (
      readinessRow.record_type !== "idp_directory_sync_run" ||
      !id ||
      id !== readinessRow.external_key ||
      (tenantId && tenantId !== input.tenantExternalKey) ||
      (rowStatus && rowStatus !== status) ||
      !createdAt ||
      createdAtMs === undefined ||
      createdAtMs > Date.now() + 300_000 ||
      (appliedAtMs !== undefined && appliedAtMs < createdAtMs) ||
      (status === "completed" && dependencies.workerIdpDirectorySyncMode(payload.mode) === "apply" && !appliedAt) ||
      !requestedById ||
      !requestedByName
    ) {
      throw workerIdpDirectorySyncRunPayloadError();
    }

    return {
      ...(appliedAt ? { appliedAt } : {}),
      createdAt,
      id,
      issues: Array.isArray(payload.issues) ? payload.issues.filter(isRecord) : [],
      ...(jobId ? { jobId } : {}),
      mode: dependencies.workerIdpDirectorySyncMode(payload.mode),
      providerName: dependencies.workerIdpDirectoryRequiredProviderName(payload.providerName),
      requestedById,
      requestedByName,
      status,
      summary: workerIdpDirectorySyncRunSummary(payload.summary),
      tenantId: input.tenantExternalKey,
      trigger
    };
  }

  function workerIdpDirectoryWebhookPayload(input: {
    deprovisionMissingUsers: boolean;
    users: WorkerIdpDirectoryUserRow[];
  }): string {
    return dependencies.canonicalWorkerJson({
      deprovisionMissingUsers: input.deprovisionMissingUsers,
      users: input.users
    });
  }

  async function upsertWorkerIdpDirectoryWebhookSecret(input: {
    client: PostgresClientLike;
    encryptionKey: string;
    jobId: string;
    nowIso: string;
    secret: string;
    tenantExternalKey: string;
    tenantUuid: string;
  }): Promise<void> {
    const secretId = await dependencies.tenantExternalKeyToUuid(
      "enterprise_idp_directory_webhook_secret",
      `${input.tenantExternalKey}:${input.jobId}`
    );
    const result = await input.client.query(idpDirectoryWebhookSecretUpsertSql, [
      secretId,
      input.tenantUuid,
      input.jobId,
      await encryptWorkerSecret({
        encryptionKey: input.encryptionKey,
        secret: input.secret
      }),
      `sha256:${await sha256Hex(input.secret)}`,
      input.nowIso
    ]);

    if (!result.rows[0]) {
      throw dependencies.createAuthorizationError(409, "idp_directory_webhook_secret_not_persisted");
    }
  }

  async function readWorkerIdpDirectoryWebhookSecret(input: {
    client: PostgresClientLike;
    encryptionKey: string;
    jobId: string;
    tenantUuid: string;
  }): Promise<string> {
    const result = await input.client.query(idpDirectoryWebhookSecretForUpdateSql, [
      input.tenantUuid,
      input.jobId
    ]);
    const row = result.rows[0];
    const encryptedSecret = nonEmptyString(row?.encrypted_secret);
    const secretSha256 = nonEmptyString(row?.secret_sha256);

    if (!row || !encryptedSecret || Number(row.encryption_version) !== 1 || !secretSha256) {
      throw dependencies.createAuthorizationError(409, "idp_directory_webhook_secret_not_configured");
    }

    const secret = await decryptWorkerSecret({
      createInvalidSecretError: () =>
        dependencies.createAuthorizationError(409, "idp_directory_webhook_secret_invalid"),
      encryptedSecret,
      encryptionKey: input.encryptionKey
    });
    const expectedHash = `sha256:${await sha256Hex(secret)}`;

    if (!(await timingSafeTokenMatch(secretSha256, expectedHash))) {
      throw dependencies.createAuthorizationError(409, "idp_directory_webhook_secret_invalid");
    }

    return secret;
  }

  function snapshotLikeIdpDirectoryUsers(value: unknown): WorkerIdpDirectoryUserRow[] {
    if (!Array.isArray(value) || value.length < 1 || value.length > 500) {
      throw dependencies.createAuthorizationError(409, "idp_directory_sync_job_users_invalid");
    }

    return value.map(dependencies.workerIdpDirectoryUserRow);
  }

  async function workerIdpDirectorySyncJobIdForCreate(input: {
    providerName: string;
    tenantExternalKey: string;
  }): Promise<string> {
    const digest = await sha256Hex([
      input.tenantExternalKey,
      input.providerName,
      crypto.randomUUID()
    ].join(":"));

    return `idp_sync_job_${digest.slice(0, 32)}`;
  }

  function ensureWorkerIdpDirectorySyncJobInput(input: {
    existingJob?: WorkerIdentityProviderDirectorySyncJob;
    requestBody: WorkerUpsertIdpDirectorySyncJobInput;
  }): void {
    if (
      input.requestBody.enabled &&
      input.requestBody.frequency !== "manual" &&
      !input.requestBody.sampleUsers.length
    ) {
      throw dependencies.createAuthorizationError(400, "idp_directory_sync_job_sample_users_required");
    }

    if (
      input.requestBody.webhookEnabled &&
      !input.requestBody.webhookSecret &&
      !input.existingJob?.webhookSecretConfigured
    ) {
      throw dependencies.createAuthorizationError(400, "idp_directory_sync_job_webhook_secret_required");
    }
  }

  async function buildWorkerIdpDirectorySyncJob(input: {
    existingJob?: WorkerIdentityProviderDirectorySyncJob;
    now: Date;
    requestBody: WorkerUpsertIdpDirectorySyncJobInput;
    tenantExternalKey: string;
  }): Promise<WorkerIdentityProviderDirectorySyncJob> {
    const providerName = input.requestBody.providerName.trim();
    const enabled = input.requestBody.enabled;
    const frequency = input.requestBody.frequency;
    const webhookEnabled = Boolean(input.requestBody.webhookEnabled);
    const webhookSecretConfigured = webhookEnabled &&
      Boolean(input.requestBody.webhookSecret || input.existingJob?.webhookSecretConfigured);
    const nextRunAt = enabled && frequency !== "manual"
      ? input.requestBody.nextRunAt ??
        input.existingJob?.nextRunAt ??
        dependencies.nextWorkerRosterSyncRunAt(frequency, input.now)
      : undefined;

    return {
      adapter:
        input.requestBody.adapter ??
        input.existingJob?.adapter ??
        workerIdpDirectoryAdapterFromProviderName(providerName),
      deprovisionMissingUsers: Boolean(input.requestBody.deprovisionMissingUsers),
      enabled,
      frequency,
      id: input.existingJob?.id ??
        input.requestBody.id ??
        await workerIdpDirectorySyncJobIdForCreate({
          providerName,
          tenantExternalKey: input.tenantExternalKey
        }),
      ...(input.existingJob?.lastRunAt ? { lastRunAt: input.existingJob.lastRunAt } : {}),
      ...(input.existingJob?.lastRunStatus ? { lastRunStatus: input.existingJob.lastRunStatus } : {}),
      mode: input.requestBody.mode,
      ...(nextRunAt ? { nextRunAt } : {}),
      providerName,
      sampleUsers: input.requestBody.sampleUsers,
      status: enabled ? "scheduled" : "paused",
      tenantId: input.tenantExternalKey,
      updatedAt: input.now.toISOString(),
      webhookEnabled,
      webhookSecretConfigured
    };
  }

  function workerIdpDirectorySyncJobRecordWrite(input: {
    job: WorkerIdentityProviderDirectorySyncJob;
    occurredAt: string;
  }): WorkerOperationalRecordWrite {
    return {
      externalKey: input.job.id,
      occurredAt: input.occurredAt,
      orderIndex: input.job.enabled ? 0 : 1,
      payload: {
        adapter: input.job.adapter,
        deprovisionMissingUsers: input.job.deprovisionMissingUsers,
        enabled: input.job.enabled,
        frequency: input.job.frequency,
        id: input.job.id,
        lastRunAt: input.job.lastRunAt,
        lastRunStatus: input.job.lastRunStatus,
        mode: input.job.mode,
        nextRunAt: input.job.nextRunAt,
        providerName: input.job.providerName,
        sampleUsers: input.job.sampleUsers,
        status: input.job.status,
        tenantId: input.job.tenantId,
        updatedAt: input.job.updatedAt,
        webhookEnabled: input.job.webhookEnabled,
        webhookSecretConfigured: input.job.webhookSecretConfigured
      },
      recordType: "idp_directory_sync_job",
      status: input.job.status,
      title: input.job.providerName
    };
  }

  function workerIdpDirectorySyncJobAuditMetadata(
    job: WorkerIdentityProviderDirectorySyncJob
  ): Record<string, string | number | boolean | null> {
    return {
      adapter: job.adapter,
      deprovisionMissingUsers: job.deprovisionMissingUsers,
      enabled: job.enabled,
      frequency: job.frequency,
      mode: job.mode,
      providerName: job.providerName,
      webhookEnabled: job.webhookEnabled,
      webhookSecretConfigured: job.webhookSecretConfigured
    };
  }

  async function workerIdpDirectoryEventPayloadHash(input: {
    deprovisionMissingUsers: boolean;
    users: WorkerIdpDirectoryUserRow[];
  }): Promise<string> {
    return sha256Hex(
      dependencies.canonicalWorkerJson({
        deprovisionMissingUsers: input.deprovisionMissingUsers,
        users: input.users
      })
    );
  }

  function workerIdpDirectoryEventId(now: Date): string {
    return `idp_event_${now.getTime()}_${crypto.randomUUID().replace(/-/g, "").slice(0, 8)}`;
  }

  function normalizeWorkerIdpDirectoryEventUsers(input: {
    adapter: WorkerIdpDirectoryAdapter;
    users: WorkerIdpDirectoryUserRow[];
  }): WorkerIdpDirectoryUserRow[] {
    return input.users.map((user) => ({
      ...user,
      email: user.email.toLowerCase(),
      groups: input.adapter === "google_workspace"
        ? user.groups.map((group) => group.toLowerCase())
        : user.groups
    }));
  }

  async function buildWorkerIdpDirectoryEvent(input: {
    deprovisionMissingUsers?: boolean;
    job: WorkerIdentityProviderDirectorySyncJob;
    now: Date;
    tenantExternalKey: string;
    trigger: "manual" | "scheduled" | "webhook";
    users: WorkerIdpDirectoryUserRow[];
    webhookReplayKey?: string;
    webhookTimestamp?: string;
  }): Promise<WorkerIdentityProviderDirectoryEvent> {
    const nowIso = input.now.toISOString();
    const users = normalizeWorkerIdpDirectoryEventUsers({
      adapter: input.job.adapter,
      users: input.users
    });
    const deprovisionMissingUsers =
      input.deprovisionMissingUsers ?? input.job.deprovisionMissingUsers;

    return {
      adapter: input.job.adapter,
      attempts: 0,
      createdAt: nowIso,
      deprovisionMissingUsers,
      id: workerIdpDirectoryEventId(input.now),
      jobId: input.job.id,
      maxAttempts: 3,
      mode: input.job.mode,
      payloadHash: await workerIdpDirectoryEventPayloadHash({
        deprovisionMissingUsers,
        users
      }),
      providerName: input.job.providerName,
      status: "queued",
      tenantId: input.tenantExternalKey,
      trigger: input.trigger,
      updatedAt: nowIso,
      userCount: users.length,
      users,
      ...(input.webhookReplayKey ? { webhookReplayKey: input.webhookReplayKey } : {}),
      ...(input.webhookTimestamp ? { webhookTimestamp: input.webhookTimestamp } : {})
    };
  }

  function workerIdpDirectoryEventRecordWrite(input: {
    event: WorkerIdentityProviderDirectoryEvent;
    occurredAt: string;
  }): WorkerOperationalRecordWrite {
    return {
      completedAt: input.event.completedAt ?? input.event.deadLetteredAt,
      externalKey: input.event.id,
      occurredAt: input.occurredAt,
      orderIndex: input.event.status === "queued" || input.event.status === "processing" ? 0 : 1,
      payload: {
        adapter: input.event.adapter,
        attempts: input.event.attempts,
        completedAt: input.event.completedAt,
        createdAt: input.event.createdAt,
        deadLetteredAt: input.event.deadLetteredAt,
        deprovisionMissingUsers: input.event.deprovisionMissingUsers,
        id: input.event.id,
        jobId: input.event.jobId,
        lastError: input.event.lastError,
        maxAttempts: input.event.maxAttempts,
        mode: input.event.mode,
        nextAttemptAt: input.event.nextAttemptAt,
        payloadHash: input.event.payloadHash,
        providerName: input.event.providerName,
        status: input.event.status,
        syncRunId: input.event.syncRunId,
        tenantId: input.event.tenantId,
        trigger: input.event.trigger,
        updatedAt: input.event.updatedAt,
        userCount: input.event.userCount,
        users: input.event.users,
        webhookReplayKey: input.event.webhookReplayKey,
        webhookTimestamp: input.event.webhookTimestamp
      },
      recordType: "idp_directory_event",
      status: input.event.status,
      title: input.event.providerName
    };
  }

  function workerIdpDirectoryEventQueuedAuditMetadata(
    event: WorkerIdentityProviderDirectoryEvent
  ): Record<string, string | number | boolean | null> {
    return {
      adapter: event.adapter,
      jobId: event.jobId,
      mode: event.mode,
      payloadHash: event.payloadHash,
      providerName: event.providerName,
      trigger: event.trigger,
      userCount: event.userCount,
      webhookReplayKey: event.webhookReplayKey ?? null
    };
  }

  function workerIdpDirectoryEventRetriedAuditMetadata(
    event: WorkerIdentityProviderDirectoryEvent
  ): Record<string, string | number | boolean | null> {
    return {
      attempt: event.attempts,
      jobId: event.jobId,
      maxAttempts: event.maxAttempts,
      mode: event.mode,
      providerName: event.providerName,
      trigger: event.trigger,
      userCount: event.userCount
    };
  }

  function markWorkerIdpDirectoryEventProcessing(
    event: WorkerIdentityProviderDirectoryEvent,
    now: Date
  ): WorkerIdentityProviderDirectoryEvent {
    if (event.status === "completed") {
      throw dependencies.createAuthorizationError(409, "idp_directory_event_completed");
    }

    return {
      ...event,
      attempts: event.attempts + 1,
      nextAttemptAt: undefined,
      status: "processing",
      updatedAt: now.toISOString()
    };
  }

  function nextWorkerIdpDirectoryRetryAt(attempts: number, from: Date): string {
    const minutes = Math.min(60, Math.max(5, 5 * 2 ** Math.max(attempts - 1, 0)));

    return new Date(from.getTime() + minutes * 60 * 1000).toISOString();
  }

  function finalizeWorkerIdpDirectoryEvent(input: {
    event: WorkerIdentityProviderDirectoryEvent;
    now: Date;
    run: WorkerIdentityProviderDirectorySyncRun;
  }): WorkerIdentityProviderDirectoryEvent {
    const completed = input.run.status === "completed";
    const exhausted = !completed && input.event.attempts >= input.event.maxAttempts;
    const status: IdpDirectoryEventStatus = completed
      ? "completed"
      : exhausted
        ? "dead_letter"
        : "retrying";
    const nowIso = input.now.toISOString();

    return {
      ...input.event,
      completedAt: status === "completed" ? nowIso : input.event.completedAt,
      deadLetteredAt: status === "dead_letter" ? nowIso : input.event.deadLetteredAt,
      lastError: completed
        ? undefined
        : `${input.run.summary.errors} validation error(s) blocked directory sync.`,
      nextAttemptAt: status === "retrying"
        ? nextWorkerIdpDirectoryRetryAt(input.event.attempts, input.now)
        : undefined,
      status,
      syncRunId: input.run.id,
      updatedAt: nowIso
    };
  }

  function workerIdpDirectorySyncJobStatusAfterRun(input: {
    job: WorkerIdentityProviderDirectorySyncJob;
    run: WorkerIdentityProviderDirectorySyncRun;
  }): WorkerIdpDirectorySyncJobStatus {
    if (!input.job.enabled) {
      return "paused";
    }

    return input.run.status === "blocked" ? "needs_attention" : "scheduled";
  }

  function workerIdpDirectorySyncJobAfterRun(input: {
    job: WorkerIdentityProviderDirectorySyncJob;
    now: Date;
    run: WorkerIdentityProviderDirectorySyncRun;
  }): WorkerIdentityProviderDirectorySyncJob {
    const completedAt = input.run.appliedAt ?? input.run.createdAt;

    return {
      ...input.job,
      lastRunAt: completedAt,
      lastRunStatus: input.run.status,
      nextRunAt: input.job.enabled && input.job.frequency !== "manual"
        ? dependencies.nextWorkerRosterSyncRunAt(input.job.frequency, new Date(completedAt))
        : undefined,
      status: workerIdpDirectorySyncJobStatusAfterRun({
        job: input.job,
        run: input.run
      }),
      updatedAt: completedAt
    };
  }

  function workerIdpDirectoryStaffRowEmail(row: QueryResultRow): string | undefined {
    const email = nonEmptyString(row.email)?.toLowerCase();

    return email && email.includes("@") ? email : undefined;
  }

  function workerIdpDirectoryHardeningUsers(input: {
    adminGroup: string;
    organizationUnit?: WorkerSsoClaimMappingOrganizationUnit;
    staffEmailDomain: string;
    staffRows: QueryResultRow[];
  }): WorkerIdpDirectoryUserRow[] {
    const existingStaff = input.staffRows.find((row) =>
      workerIdpDirectoryStaffRowEmail(row)?.endsWith(`@${input.staffEmailDomain}`)
    ) ?? input.staffRows[0];
    const existingStaffEmail = existingStaff ? workerIdpDirectoryStaffRowEmail(existingStaff) : undefined;
    const existingStaffName = nonEmptyString(existingStaff?.name);
    const existingStaffOrganizationUnitId =
      nonEmptyString(existingStaff?.organization_unit_external_key) ??
      input.organizationUnit?.id;
    const users: WorkerIdpDirectoryUserRow[] = [
      {
        email: `directory.admin@${input.staffEmailDomain}`,
        groups: [input.adminGroup],
        name: "Directory Admin",
        ...(input.organizationUnit?.id ? { organizationUnitId: input.organizationUnit.id } : {}),
        status: "active"
      }
    ];

    if (existingStaffEmail) {
      users.push({
        email: existingStaffEmail,
        groups: ["northview-staff"],
        name: existingStaffName ?? "Existing staff",
        ...(existingStaffOrganizationUnitId
          ? { organizationUnitId: existingStaffOrganizationUnitId }
          : {}),
        status: "active"
      });
    }

    return users;
  }

  function workerIdpDirectorySyncRunId(mode: IdpDirectorySyncMode): string {
    return `idp_sync_${mode}_${crypto.randomUUID().replace(/-/g, "").slice(0, 24)}`;
  }

  function buildWorkerIdpDirectorySyncRun(input: {
    authority: WorkerSessionAuthority;
    existingEmails: Set<string>;
    jobId?: string;
    mode: IdpDirectorySyncMode;
    nowIso: string;
    providerName: string;
    tenantExternalKey: string;
    trigger?: "manual" | "scheduled" | "webhook";
    users: WorkerIdpDirectoryUserRow[];
  }): WorkerIdentityProviderDirectorySyncRun {
    const uniqueEmails = new Set(input.users.map((user) => user.email.toLowerCase()));
    const staffToUpdate = [...uniqueEmails].filter((email) => input.existingEmails.has(email)).length;
    const staffToCreate = uniqueEmails.size - staffToUpdate;
    const summary = {
      errors: 0,
      sessionsToRevoke: 0,
      skipped: input.users.length - uniqueEmails.size,
      staffToCreate,
      staffToDeprovision: 0,
      staffToUpdate,
      usersSeen: input.users.length,
      warnings: 0
    };

    return {
      ...(input.mode === "apply" ? { appliedAt: input.nowIso } : {}),
      createdAt: input.nowIso,
      id: workerIdpDirectorySyncRunId(input.mode),
      issues: [],
      ...(input.jobId ? { jobId: input.jobId } : {}),
      mode: input.mode,
      providerName: input.providerName,
      requestedById: input.authority.userExternalKey,
      requestedByName: input.authority.userName,
      status: "completed",
      summary,
      tenantId: input.tenantExternalKey,
      trigger: input.trigger ?? "manual"
    };
  }

  function workerIdpDirectorySyncRunRecordWrite(input: {
    occurredAt: string;
    run: WorkerIdentityProviderDirectorySyncRun;
  }): WorkerOperationalRecordWrite {
    return {
      completedAt: input.run.appliedAt ?? input.run.createdAt,
      externalKey: input.run.id,
      occurredAt: input.occurredAt,
      orderIndex: input.run.mode === "apply" ? 0 : 1,
      payload: {
        appliedAt: input.run.appliedAt,
        createdAt: input.run.createdAt,
        id: input.run.id,
        issues: input.run.issues,
        ...(input.run.jobId ? { jobId: input.run.jobId } : {}),
        mode: input.run.mode,
        providerName: input.run.providerName,
        requestedById: input.run.requestedById,
        requestedByName: input.run.requestedByName,
        status: input.run.status,
        summary: input.run.summary,
        tenantId: input.run.tenantId,
        trigger: input.run.trigger
      },
      recordType: "idp_directory_sync_run",
      status: input.run.status,
      title: `${input.run.providerName} ${input.run.mode} run`
    };
  }

  function workerIdpDirectorySyncRunAuditMetadata(
    run: WorkerIdentityProviderDirectorySyncRun
  ): Record<string, string | number | boolean | null> {
    return {
      errors: run.summary.errors,
      hardening: true,
      jobId: run.jobId ?? null,
      mode: run.mode,
      providerName: run.providerName,
      sessionsToRevoke: run.summary.sessionsToRevoke,
      staffToCreate: run.summary.staffToCreate,
      staffToDeprovision: run.summary.staffToDeprovision,
      staffToUpdate: run.summary.staffToUpdate,
      status: run.status,
      trigger: run.trigger,
      usersSeen: run.summary.usersSeen,
      warnings: run.summary.warnings
    };
  }

  type WorkerIdpDirectoryStaffAccount = {
    createdAt?: string;
    email: string;
    externalKey: string;
    metadata: Record<string, unknown>;
    name: string;
    organizationUnitId?: string;
    organizationUnitUuid?: string;
    roles: EnterpriseRole[];
    status: "active" | "invited" | "suspended" | "deprovisioned";
    userUuid: string;
  };

  type WorkerPreparedIdpDirectoryUpsert = {
    email: string;
    existing?: WorkerIdpDirectoryStaffAccount;
    externalId?: string;
    name: string;
    organizationUnitId?: string;
    organizationUnitUuid?: string;
    roles: EnterpriseRole[];
  };

  type WorkerPreparedIdpDirectorySync = {
    issues: Record<string, unknown>[];
    staffToDeprovision: {
      reason: string;
      staff: WorkerIdpDirectoryStaffAccount;
    }[];
    staffToUpsert: WorkerPreparedIdpDirectoryUpsert[];
    summary: WorkerIdentityProviderDirectorySyncRun["summary"];
  };

  function workerIdpDirectoryStaffStatus(value: unknown): WorkerIdpDirectoryStaffAccount["status"] {
    if (
      value === "active" ||
      value === "invited" ||
      value === "suspended" ||
      value === "deprovisioned"
    ) {
      return value;
    }

    throw dependencies.createAuthorizationError(409, "idp_directory_staff_status_invalid");
  }

  function workerIdpDirectoryStaffAccountFromRow(row: QueryResultRow): WorkerIdpDirectoryStaffAccount {
    const userUuid = nonEmptyString(row.user_uuid);
    const externalKey = nonEmptyString(row.external_key);
    const email = nonEmptyString(row.email)?.toLowerCase();
    const name = nonEmptyString(row.name);
    const metadata = isRecord(row.metadata) ? row.metadata : {};
    const roles = dependencies.stringArrayFromPg(row.roles)
      .filter((role): role is EnterpriseRole => enterpriseRoles.has(role as EnterpriseRole));

    if (!userUuid || !externalKey || !email || !workerSsoEmailPattern.test(email) || !name) {
      throw dependencies.createAuthorizationError(409, "idp_directory_staff_row_invalid");
    }

    return {
      ...(isoTimestamp(row.created_at) ? { createdAt: isoTimestamp(row.created_at) } : {}),
      email,
      externalKey,
      metadata,
      name,
      ...(nonEmptyString(row.organization_unit_external_key)
        ? { organizationUnitId: nonEmptyString(row.organization_unit_external_key) }
        : {}),
      ...(nonEmptyString(row.organization_unit_uuid)
        ? { organizationUnitUuid: nonEmptyString(row.organization_unit_uuid) }
        : {}),
      roles,
      status: workerIdpDirectoryStaffStatus(row.status),
      userUuid
    };
  }

  function workerIdpDirectoryClaimsFromUser(
    user: WorkerIdpDirectoryUserRow
  ): Record<string, WorkerSsoClaimValue> {
    return {
      ...(user.claims ?? {}),
      ...(user.groups.length ? { groups: user.groups } : {})
    };
  }

  function sameWorkerRoleSet(left: EnterpriseRole[], right: EnterpriseRole[]): boolean {
    const leftSet = new Set(left);
    const rightSet = new Set(right);

    return leftSet.size === rightSet.size && [...leftSet].every((role) => rightSet.has(role));
  }

  function workerIdpDirectoryIssue(input: {
    email?: string;
    level: "warning" | "error";
    message: string;
    rowIndex: number;
  }): Record<string, unknown> {
    return {
      ...(input.email ? { email: input.email } : {}),
      level: input.level,
      message: input.message,
      rowIndex: input.rowIndex
    };
  }

  async function resolveWorkerIdpDirectoryOrganizationUnit(input: {
    client: PostgresClientLike;
    existing?: WorkerIdpDirectoryStaffAccount;
    requestedOrganizationUnitId?: string;
    tenantUuid: string;
  }): Promise<{ externalKey?: string; uuid?: string }> {
    if (!input.requestedOrganizationUnitId) {
      return {
        externalKey: input.existing?.organizationUnitId,
        uuid: input.existing?.organizationUnitUuid
      };
    }

    const organizationUnit = await dependencies.resolveWorkerSsoClaimMappingOrganizationUnit({
      client: input.client,
      organizationUnitId: input.requestedOrganizationUnitId,
      tenantUuid: input.tenantUuid
    });

    if (!organizationUnit) {
      return {};
    }

    return {
      externalKey: organizationUnit.id,
      uuid: organizationUnit.uuid
    };
  }

  async function prepareWorkerIdpDirectorySync(input: {
    authority: WorkerAuditAuthority;
    client: PostgresClientLike;
    mappings: WorkerSsoClaimMappingLike[];
    requestBody: WorkerRunIdpDirectorySyncInput;
    securityPolicy: TenantSecurityPolicy;
    staffAccounts: WorkerIdpDirectoryStaffAccount[];
    tenantExternalKey: string;
    tenantUuid: string;
  }): Promise<WorkerPreparedIdpDirectorySync> {
    const issues: Record<string, unknown>[] = [];
    const staffToUpsert: WorkerPreparedIdpDirectoryUpsert[] = [];
    const staffToDeprovision: WorkerPreparedIdpDirectorySync["staffToDeprovision"] = [];
    const seenEmails = new Set<string>();
    const seenActiveEmails = new Set<string>();
    const staffByEmail = new Map(input.staffAccounts.map((staff) => [staff.email, staff]));
    let staffToCreate = 0;
    let staffToUpdate = 0;
    let skipped = 0;

    for (const [rowIndex, user] of input.requestBody.users.entries()) {
      const email = user.email.toLowerCase();
      const existing = staffByEmail.get(email);

      seenEmails.add(email);

      if (user.status === "active") {
        seenActiveEmails.add(email);

        try {
          const evaluation = dependencies.buildWorkerSsoClaimsEvaluation({
            mappings: input.mappings,
            policy: input.securityPolicy,
            requestBody: {
              claims: workerIdpDirectoryClaimsFromUser(user),
              email
            },
            tenantExternalKey: input.tenantExternalKey
          });

          if (!evaluation.allowed) {
            issues.push(workerIdpDirectoryIssue({
              email,
              level: "error",
              message: evaluation.blockReason ?? "SSO claim mapping did not assign a staff role.",
              rowIndex
            }));
            skipped += 1;
            continue;
          }

          const roles = dependencies.normalizeWorkerStaffRoles(evaluation.assignedRoles, false);
          const organizationUnit = await resolveWorkerIdpDirectoryOrganizationUnit({
            client: input.client,
            existing,
            requestedOrganizationUnitId: user.organizationUnitId ?? evaluation.organizationUnitId,
            tenantUuid: input.tenantUuid
          });
          const name = user.name ?? existing?.name ?? email.split("@")[0] ?? "Staff user";

          staffToUpsert.push({
            email,
            existing,
            ...(user.externalId ? { externalId: user.externalId } : {}),
            name,
            organizationUnitId: organizationUnit.externalKey,
            organizationUnitUuid: organizationUnit.uuid,
            roles
          });

          if (!existing) {
            staffToCreate += 1;
          } else if (
            existing.status !== "active" ||
            existing.name !== name ||
            existing.organizationUnitId !== organizationUnit.externalKey ||
            !sameWorkerRoleSet(existing.roles, roles)
          ) {
            staffToUpdate += 1;
          } else {
            skipped += 1;
          }
        } catch (error) {
          issues.push(workerIdpDirectoryIssue({
            email,
            level: "error",
            message: error instanceof Error ? error.message : "SSO claim evaluation failed.",
            rowIndex
          }));
          skipped += 1;
        }

        continue;
      }

      if (!existing || existing.status === "deprovisioned") {
        skipped += 1;
        continue;
      }

      if (
        existing.externalKey === input.authority.userExternalKey ||
        existing.roles.includes("owner")
      ) {
        issues.push(workerIdpDirectoryIssue({
          email,
          level: "warning",
          message: "Owner or active actor cannot be deprovisioned by IdP sync.",
          rowIndex
        }));
        skipped += 1;
        continue;
      }

      staffToDeprovision.push({
        reason: `IdP directory sync marked ${email} as ${user.status}.`,
        staff: existing
      });
    }

    if (input.requestBody.deprovisionMissingUsers) {
      for (const staff of input.staffAccounts) {
        if (
          staff.status === "deprovisioned" ||
          seenEmails.has(staff.email) ||
          seenActiveEmails.has(staff.email)
        ) {
          continue;
        }

        if (
          staff.externalKey === input.authority.userExternalKey ||
          staff.roles.includes("owner")
        ) {
          issues.push(workerIdpDirectoryIssue({
            email: staff.email,
            level: "warning",
            message: "Missing-feed owner or actor was not deprovisioned.",
            rowIndex: -1
          }));
          skipped += 1;
          continue;
        }

        staffToDeprovision.push({
          reason: `IdP directory sync did not include ${staff.email} in the authoritative feed.`,
          staff
        });
      }
    }

    const warnings = issues.filter((issue) => issue.level === "warning").length;
    const errors = issues.filter((issue) => issue.level === "error").length;

    return {
      issues,
      staffToDeprovision,
      staffToUpsert,
      summary: {
        errors,
        sessionsToRevoke: 0,
        skipped,
        staffToCreate,
        staffToDeprovision: staffToDeprovision.length,
        staffToUpdate,
        usersSeen: input.requestBody.users.length,
        warnings
      }
    };
  }

  function buildWorkerPreparedIdpDirectorySyncRun(input: {
    authority: WorkerAuditAuthority;
    nowIso: string;
    prepared: WorkerPreparedIdpDirectorySync;
    requestBody: WorkerRunIdpDirectorySyncInput;
    sessionsToRevoke: EnterpriseSession[];
    tenantExternalKey: string;
  }): WorkerIdentityProviderDirectorySyncRun {
    const status: IdpDirectorySyncRunStatus = input.prepared.summary.errors ? "blocked" : "completed";
    const shouldApply = input.requestBody.mode === "apply" && status === "completed";

    return {
      ...(shouldApply ? { appliedAt: input.nowIso } : {}),
      createdAt: input.nowIso,
      id: workerIdpDirectorySyncRunId(input.requestBody.mode),
      issues: input.prepared.issues,
      ...(input.requestBody.jobId ? { jobId: input.requestBody.jobId } : {}),
      mode: input.requestBody.mode,
      providerName: input.requestBody.providerName,
      requestedById: input.authority.userExternalKey,
      requestedByName: input.authority.userName,
      status,
      summary: {
        ...input.prepared.summary,
        sessionsToRevoke: shouldApply ? input.sessionsToRevoke.length : 0
      },
      tenantId: input.tenantExternalKey,
      trigger: input.requestBody.trigger ?? "manual"
    };
  }

  async function idpDirectorySyncGeneratedExternalKey(input: {
    email: string;
    externalId?: string;
    providerName: string;
    tenantExternalKey: string;
  }): Promise<string> {
    const digest = await sha256Hex([
      input.tenantExternalKey,
      input.providerName,
      input.externalId ?? input.email
    ].join(":"));

    return `user_idp_${digest.slice(0, 32)}`;
  }

  function idpDirectorySyncUserMetadata(input: {
    existing?: WorkerIdpDirectoryStaffAccount;
    externalId?: string;
    nowIso: string;
    providerName: string;
    runId: string;
  }): Record<string, unknown> {
    const resourcesCreated = typeof input.existing?.metadata.resourcesCreated === "number"
      ? input.existing.metadata.resourcesCreated
      : 0;

    return {
      idpProviderName: input.providerName,
      idpSyncRunId: input.runId,
      lastActiveAt: input.nowIso,
      resourcesCreated,
      source: "worker.idp_directory_sync",
      ...(input.externalId ? { idpExternalId: input.externalId } : {})
    };
  }

  function idpDirectorySyncRunAuditMetadata(
    run: WorkerIdentityProviderDirectorySyncRun
  ): Record<string, string | number | boolean | null> {
    return {
      ...workerIdpDirectorySyncRunAuditMetadata(run),
      hardening: false
    };
  }

  async function applyWorkerPreparedIdpDirectorySync(input: {
    authority: WorkerAuditAuthority;
    client: PostgresClientLike;
    nowIso: string;
    prepared: WorkerPreparedIdpDirectorySync;
    run: WorkerIdentityProviderDirectorySyncRun;
    sessionsToRevoke: EnterpriseSession[];
    tenantUuid: string;
  }): Promise<void> {
    for (const upsert of input.prepared.staffToUpsert) {
      const externalKey = upsert.existing?.externalKey ??
        await idpDirectorySyncGeneratedExternalKey({
          email: upsert.email,
          externalId: upsert.externalId,
          providerName: input.run.providerName,
          tenantExternalKey: input.run.tenantId
        });
      const userUuid = upsert.existing?.userUuid ??
        await dependencies.tenantExternalKeyToUuid("enterprise_user", externalKey);
      const metadata = idpDirectorySyncUserMetadata({
        existing: upsert.existing,
        externalId: upsert.externalId,
        nowIso: input.nowIso,
        providerName: input.run.providerName,
        runId: input.run.id
      });

      assertNoOutboxSecretFields(
        metadata,
        () => dependencies.createAuthorizationError(409, "idp_directory_sync_metadata_invalid")
      );

      const userResult = await input.client.query(idpDirectorySyncStaffUpsertSql, [
        userUuid,
        input.tenantUuid,
        upsert.organizationUnitUuid ?? null,
        externalKey,
        upsert.email,
        upsert.name,
        metadata,
        input.nowIso
      ]);

      if (!userResult.rows[0]) {
        throw dependencies.createAuthorizationError(409, "idp_directory_sync_user_not_persisted");
      }

      await input.client.query(dependencies.userRolesDeleteSql, [
        input.tenantUuid,
        userUuid
      ]);
      const insertedRolesResult = await input.client.query(dependencies.userRolesInsertSql, [
        input.tenantUuid,
        userUuid,
        input.authority.userUuid && input.authority.userUuid !== userUuid
          ? input.authority.userUuid
          : null,
        input.nowIso,
        upsert.roles
      ]);
      const insertedRoles = insertedRolesResult.rows.map(dependencies.userRoleFromRow);

      if (
        insertedRoles.length !== upsert.roles.length ||
        insertedRoles.some((role, index) => role !== upsert.roles[index])
      ) {
        throw dependencies.createAuthorizationError(409, "idp_directory_sync_roles_not_persisted");
      }
    }

    for (const deprovision of input.prepared.staffToDeprovision) {
      const metadataPatch = {
        deprovisionedByExternalKey: input.authority.userExternalKey,
        deprovisionedByName: input.authority.userName,
        deprovisionedVia: "idp-directory-sync",
        idpSyncRunId: input.run.id,
        reason: deprovision.reason
      };

      assertNoOutboxSecretFields(
        metadataPatch,
        () => dependencies.createAuthorizationError(409, "idp_directory_sync_metadata_invalid")
      );

      const updateResult = await input.client.query(dependencies.userDeprovisionUpdateSql, [
        input.tenantUuid,
        deprovision.staff.externalKey,
        input.nowIso,
        metadataPatch
      ]);

      if (!updateResult.rows[0]) {
        throw dependencies.createAuthorizationError(409, "idp_directory_sync_deprovision_not_persisted");
      }
    }

    if (input.sessionsToRevoke.length) {
      const revokeMetadata = {
        revokedByExternalKey: input.authority.userExternalKey,
        revokedByName: input.authority.userName,
        revokedVia: "idp-directory-sync",
        syncRunId: input.run.id
      };

      assertNoOutboxSecretFields(
        revokeMetadata,
        () => dependencies.createAuthorizationError(409, "idp_directory_sync_session_metadata_invalid")
      );

      const revokeResult = await input.client.query(dependencies.userDeprovisionSessionsRevokeSql, [
        input.tenantUuid,
        input.sessionsToRevoke.map((session) => session.id),
        input.nowIso,
        revokeMetadata,
        input.run.tenantId
      ]);
      const revokedIds = revokeResult.rows.map((row) =>
        dependencies.enterpriseSessionFromRow(row as EnterpriseSessionRow, input.run.tenantId).id
      );

      if (
        revokedIds.length !== input.sessionsToRevoke.length ||
        input.sessionsToRevoke.some((session) => !revokedIds.includes(session.id))
      ) {
        throw dependencies.createAuthorizationError(409, "idp_directory_sync_sessions_not_revoked");
      }
    }
  }

  async function runWorkerIdpDirectorySyncInTransaction(input: {
    authority: WorkerAuditAuthority;
    client: PostgresClientLike;
    now: Date;
    request: Request;
    requestBody: WorkerRunIdpDirectorySyncInput;
    requestId: string;
    tenantExternalKey: string;
    tenantUuid: string;
  }): Promise<WorkerIdentityProviderDirectorySyncRun> {
    const tenantResult = await input.client.query(dependencies.ssoConfigurationForUpdateSql, [
      input.tenantUuid,
      input.tenantExternalKey
    ]);

    if (!tenantResult.rows[0]) {
      throw dependencies.createAuthorizationError(503, "tenant_identity_configuration_missing");
    }

    const securityPolicy = dependencies.tenantSecurityPolicyFromRow(tenantResult.rows[0]);
    const adapter =
      input.requestBody.adapter ??
      workerIdpDirectoryAdapterFromProviderName(input.requestBody.providerName);
    const normalizedUsers = input.requestBody.users.map((user) => ({
      ...user,
      email: user.email.toLowerCase(),
      groups: adapter === "google_workspace"
        ? user.groups.map((group) => group.toLowerCase())
        : user.groups
    }));
    const mappings = await dependencies.readWorkerSsoClaimMappingsForEvaluation({
      client: input.client,
      tenantExternalKey: input.tenantExternalKey,
      tenantUuid: input.tenantUuid
    });
    const staffResult = await input.client.query(idpDirectorySyncStaffForUpdateSql, [
      input.tenantUuid
    ]);
    const staffAccounts = staffResult.rows.map(workerIdpDirectoryStaffAccountFromRow);
    const prepared = await prepareWorkerIdpDirectorySync({
      authority: input.authority,
      client: input.client,
      mappings,
      requestBody: {
        ...input.requestBody,
        adapter,
        users: normalizedUsers
      },
      securityPolicy,
      staffAccounts,
      tenantExternalKey: input.tenantExternalKey,
      tenantUuid: input.tenantUuid
    });
    const deprovisionExternalKeys = prepared.staffToDeprovision.map((item) => item.staff.externalKey);
    const sessionsToRevoke = deprovisionExternalKeys.length
      ? (await input.client.query(idpDirectorySyncActiveSessionsForUpdateSql, [
          input.tenantUuid,
          input.tenantExternalKey,
          deprovisionExternalKeys
        ])).rows.map((row) =>
          dependencies.enterpriseSessionFromRow(row as EnterpriseSessionRow, input.tenantExternalKey)
        )
      : [];
    const nowIso = input.now.toISOString();
    const run = buildWorkerPreparedIdpDirectorySyncRun({
      authority: input.authority,
      nowIso,
      prepared,
      requestBody: {
        ...input.requestBody,
        adapter,
        users: normalizedUsers
      },
      sessionsToRevoke,
      tenantExternalKey: input.tenantExternalKey
    });
    const shouldApply = run.mode === "apply" && run.status === "completed";

    if (shouldApply && run.summary.staffToCreate) {
      const planUsageResult = await input.client.query(dependencies.usageReportPlanUsageSql, [input.tenantUuid]);

      if (!planUsageResult.rows[0]) {
        throw dependencies.createAuthorizationError(503, "plan_usage_authority_missing");
      }

      const planUsage = await dependencies.planUsageFromRow(
        dependencies.usageOperationalRecordRowFromQueryRow(
          planUsageResult.rows[0],
          "plan_usage_snapshot"
        ),
        input.tenantExternalKey
      );

      dependencies.assertWorkerInvitationSeatCapacity({
        additionalSeats: run.summary.staffToCreate,
        planUsage
      });
    }

    await dependencies.upsertOperationalRecord({
      client: input.client,
      record: workerIdpDirectorySyncRunRecordWrite({
        occurredAt: nowIso,
        run
      }),
      tenantUuid: input.tenantUuid
    });

    if (shouldApply) {
      await applyWorkerPreparedIdpDirectorySync({
        authority: input.authority,
        client: input.client,
        nowIso,
        prepared,
        run,
        sessionsToRevoke,
        tenantUuid: input.tenantUuid
      });
    }

    await dependencies.appendAuditLogEntry({
      action: "idp.directory_sync.run",
      authority: input.authority,
      client: input.client,
      createdAt: input.now,
      entityId: run.id,
      entityType: "idp_directory_sync",
      metadata: idpDirectorySyncRunAuditMetadata(run),
      request: input.request,
      requestId: input.requestId,
      tenantExternalKey: input.tenantExternalKey,
      tenantUuid: input.tenantUuid
    });

    if (shouldApply) {
      for (const deprovision of prepared.staffToDeprovision) {
        const revokedSessionCount = sessionsToRevoke.filter(
          (session) => session.userId === deprovision.staff.externalKey
        ).length;

        await dependencies.appendAuditLogEntry({
          action: "teacher.deprovisioned",
          authority: input.authority,
          client: input.client,
          createdAt: input.now,
          entityId: deprovision.staff.externalKey,
          entityType: "teacher",
          metadata: {
            reason: deprovision.reason,
            revokedSessionCount,
            source: "idp_directory_sync",
            syncRunId: run.id
          },
          request: input.request,
          requestId: input.requestId,
          tenantExternalKey: input.tenantExternalKey,
          tenantUuid: input.tenantUuid
        });
      }

      for (const session of sessionsToRevoke) {
        await dependencies.appendAuditLogEntry({
          action: "session.revoked",
          authority: input.authority,
          client: input.client,
          createdAt: input.now,
          entityId: session.id,
          entityType: "session",
          metadata: {
            deviceName: session.deviceName,
            source: "idp_directory_sync",
            syncRunId: run.id,
            userId: session.userId
          },
          request: input.request,
          requestId: input.requestId,
          tenantExternalKey: input.tenantExternalKey,
          tenantUuid: input.tenantUuid
        });
      }
    }

    return run;
  }

  async function runIdpDirectorySyncInPostgres(input: {
    audience: string;
    config: Config;
    connectionString: string;
    createPostgresClient(connectionString: string): PostgresClientLike;
    now: Date;
    request: Request;
    requestBody: WorkerRunIdpDirectorySyncInput;
    requestId: string;
    tenantExternalKey: string;
  }): Promise<WorkerIdentityProviderDirectorySyncRun> {
    const sessionProof = dependencies.requiredSessionProof(input.request);
    const tenantUuid = await dependencies.tenantExternalKeyToUuid("enterprise_tenant", input.tenantExternalKey);
    return withWorkerPostgresTransaction({
      serviceName: dependencies.serviceName,
      beginStatement: "BEGIN ISOLATION LEVEL SERIALIZABLE",
      clientEndError: "idp_directory_sync_write_model_client_end_failed",
      connectionString: input.connectionString,
      createPostgresClient: input.createPostgresClient,
      rollbackError: "idp_directory_sync_write_model_rollback_failed",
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

      const run = await runWorkerIdpDirectorySyncInTransaction({
        authority,
        client,
        now: input.now,
        request: input.request,
        requestBody: input.requestBody,
        requestId: input.requestId,
        tenantExternalKey: input.tenantExternalKey,
        tenantUuid
      });

      return run;
      }
    });
  }

  async function upsertIdpDirectorySyncJobInPostgres(input: {
    audience: string;
    config: Config;
    connectionString: string;
    createPostgresClient(connectionString: string): PostgresClientLike;
    now: Date;
    request: Request;
    requestBody: WorkerUpsertIdpDirectorySyncJobInput;
    requestId: string;
    tenantExternalKey: string;
    webhookSecretEncryptionKey?: string;
  }): Promise<WorkerIdentityProviderDirectorySyncJob> {
    const sessionProof = dependencies.requiredSessionProof(input.request);
    const tenantUuid = await dependencies.tenantExternalKeyToUuid("enterprise_tenant", input.tenantExternalKey);
    const webhookSecretEncryptionKey = input.requestBody.webhookSecret
      ? requiredWorkerSecretEnv(
          input.webhookSecretEncryptionKey,
          "ENTERPRISE_IDP_WEBHOOK_SECRET_ENCRYPTION_KEY",
          (code) => dependencies.createAuthorizationError(503, code)
        )
      : undefined;
    return withWorkerPostgresTransaction({
      serviceName: dependencies.serviceName,
      beginStatement: "BEGIN ISOLATION LEVEL SERIALIZABLE",
      clientEndError: "idp_directory_sync_job_write_model_client_end_failed",
      connectionString: input.connectionString,
      createPostgresClient: input.createPostgresClient,
      rollbackError: "idp_directory_sync_job_write_model_rollback_failed",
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

      let existingJob: WorkerIdentityProviderDirectorySyncJob | undefined;

      if (input.requestBody.id) {
        const jobResult = await client.query(idpDirectorySyncJobForUpdateSql, [
          tenantUuid,
          input.requestBody.id
        ]);

        if (!jobResult.rows[0]) {
          throw dependencies.createAuthorizationError(404, "idp_directory_sync_job_not_found");
        }

        existingJob = await workerIdpDirectorySyncJobFromOperationalRow({
          row: jobResult.rows[0],
          tenantExternalKey: input.tenantExternalKey
        });
      }

      ensureWorkerIdpDirectorySyncJobInput({
        existingJob,
        requestBody: input.requestBody
      });

      const job = await buildWorkerIdpDirectorySyncJob({
        existingJob,
        now: input.now,
        requestBody: input.requestBody,
        tenantExternalKey: input.tenantExternalKey
      });

      await dependencies.upsertOperationalRecord({
        client,
        record: workerIdpDirectorySyncJobRecordWrite({
          job,
          occurredAt: input.now.toISOString()
        }),
        tenantUuid
      });

      if (input.requestBody.webhookSecret && webhookSecretEncryptionKey) {
        await upsertWorkerIdpDirectoryWebhookSecret({
          client,
          encryptionKey: webhookSecretEncryptionKey,
          jobId: job.id,
          nowIso: input.now.toISOString(),
          secret: input.requestBody.webhookSecret,
          tenantExternalKey: input.tenantExternalKey,
          tenantUuid
        });
      }

      await dependencies.appendAuditLogEntry({
        action: "idp.directory_sync.scheduled",
        authority,
        client,
        createdAt: input.now,
        entityId: job.id,
        entityType: "idp_directory_sync_job",
        metadata: workerIdpDirectorySyncJobAuditMetadata(job),
        request: input.request,
        requestId: input.requestId,
        tenantExternalKey: input.tenantExternalKey,
        tenantUuid
      });

      return job;
      }
    });
  }

  async function runIdpDirectorySyncJobInPostgres(input: {
    audience: string;
    config: Config;
    connectionString: string;
    createPostgresClient(connectionString: string): PostgresClientLike;
    now: Date;
    request: Request;
    requestBody: WorkerRunIdpDirectorySyncJobInput;
    requestId: string;
    tenantExternalKey: string;
  }): Promise<{
    event: WorkerIdentityProviderDirectoryEvent;
    job: WorkerIdentityProviderDirectorySyncJob;
    syncRun: WorkerIdentityProviderDirectorySyncRun;
  }> {
    const sessionProof = dependencies.requiredSessionProof(input.request);
    const tenantUuid = await dependencies.tenantExternalKeyToUuid("enterprise_tenant", input.tenantExternalKey);

    return withWorkerPostgresTransaction({
      serviceName: dependencies.serviceName,
      beginStatement: "BEGIN ISOLATION LEVEL SERIALIZABLE",
      clientEndError: "idp_directory_sync_job_run_write_model_client_end_failed",
      connectionString: input.connectionString,
      createPostgresClient: input.createPostgresClient,
      rollbackError: "idp_directory_sync_job_run_write_model_rollback_failed",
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

        const jobResult = await client.query(idpDirectorySyncJobForUpdateSql, [
          tenantUuid,
          input.requestBody.jobId
        ]);

        if (!jobResult.rows[0]) {
          throw dependencies.createAuthorizationError(404, "idp_directory_sync_job_not_found");
        }

        const job = await workerIdpDirectorySyncJobFromOperationalRow({
          row: jobResult.rows[0],
          tenantExternalKey: input.tenantExternalKey
        });

        if (!job.enabled) {
          throw dependencies.createAuthorizationError(409, "idp_directory_sync_job_paused");
        }

        if (!job.sampleUsers.length) {
          throw dependencies.createAuthorizationError(409, "idp_directory_sync_job_no_users");
        }

        const trigger = input.requestBody.trigger ?? "manual";
        const queuedEvent = await buildWorkerIdpDirectoryEvent({
          job,
          now: input.now,
          tenantExternalKey: input.tenantExternalKey,
          trigger,
          users: job.sampleUsers
        });

        await dependencies.upsertOperationalRecord({
          client,
          record: workerIdpDirectoryEventRecordWrite({
            event: queuedEvent,
            occurredAt: queuedEvent.createdAt
          }),
          tenantUuid
        });
        await dependencies.appendAuditLogEntry({
          action: "idp.directory_event.queued",
          authority,
          client,
          createdAt: input.now,
          entityId: queuedEvent.id,
          entityType: "idp_directory_event",
          metadata: workerIdpDirectoryEventQueuedAuditMetadata(queuedEvent),
          request: input.request,
          requestId: input.requestId,
          tenantExternalKey: input.tenantExternalKey,
          tenantUuid
        });

        const processingEvent = markWorkerIdpDirectoryEventProcessing(queuedEvent, input.now);

        await dependencies.upsertOperationalRecord({
          client,
          record: workerIdpDirectoryEventRecordWrite({
            event: processingEvent,
            occurredAt: processingEvent.updatedAt
          }),
          tenantUuid
        });

        const syncRun = await runWorkerIdpDirectorySyncInTransaction({
          authority,
          client,
          now: input.now,
          request: input.request,
          requestBody: {
            adapter: job.adapter,
            deprovisionMissingUsers: job.deprovisionMissingUsers,
            jobId: job.id,
            mode: job.mode,
            providerName: job.providerName,
            trigger,
            users: processingEvent.users
          },
          requestId: input.requestId,
          tenantExternalKey: input.tenantExternalKey,
          tenantUuid
        });
        const updatedJob = workerIdpDirectorySyncJobAfterRun({
          job,
          now: input.now,
          run: syncRun
        });

        await dependencies.upsertOperationalRecord({
          client,
          record: workerIdpDirectorySyncJobRecordWrite({
            job: updatedJob,
            occurredAt: updatedJob.updatedAt
          }),
          tenantUuid
        });

        const finalizedEvent = finalizeWorkerIdpDirectoryEvent({
          event: processingEvent,
          now: input.now,
          run: syncRun
        });

        await dependencies.upsertOperationalRecord({
          client,
          record: workerIdpDirectoryEventRecordWrite({
            event: finalizedEvent,
            occurredAt: finalizedEvent.updatedAt
          }),
          tenantUuid
        });

        return {
          event: finalizedEvent,
          job: updatedJob,
          syncRun
        };
      }
    });
  }

  function workerIdpDirectoryWebhookAuthority(
    job: WorkerIdentityProviderDirectorySyncJob
  ): WorkerAuditAuthority {
    return {
      roles: ["school_admin"],
      userExternalKey: `idp_webhook_${job.id}`,
      userName: `${job.providerName} webhook`
    };
  }

  async function runIdpDirectoryWebhookInPostgres(input: {
    connectionString: string;
    createPostgresClient(connectionString: string): PostgresClientLike;
    now: Date;
    rateLimitConfig: WorkerAppRateLimitConfig;
    request: Request;
    requestBody: WorkerRunIdpDirectoryWebhookInput;
    requestId: string;
    tenantExternalKey: string;
    webhookSecretEncryptionKey?: string;
  }): Promise<{
    event: WorkerIdentityProviderDirectoryEvent;
    job: WorkerIdentityProviderDirectorySyncJob;
    replayed: boolean;
    syncRun: WorkerIdentityProviderDirectorySyncRun;
  }> {
    const encryptionKey = requiredWorkerSecretEnv(
      input.webhookSecretEncryptionKey,
      "ENTERPRISE_IDP_WEBHOOK_SECRET_ENCRYPTION_KEY",
      (code) => dependencies.createAuthorizationError(503, code)
    );
    const tenantUuid = await dependencies.tenantExternalKeyToUuid("enterprise_tenant", input.tenantExternalKey);

    return withWorkerPostgresTransaction({
      serviceName: dependencies.serviceName,
      beginStatement: "BEGIN ISOLATION LEVEL SERIALIZABLE",
      clientEndError: "idp_directory_webhook_write_model_client_end_failed",
      connectionString: input.connectionString,
      createPostgresClient: input.createPostgresClient,
      rollbackError: "idp_directory_webhook_write_model_rollback_failed",
      run: async (client) => {
        await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenantUuid]);

        const jobResult = await client.query(idpDirectorySyncJobForUpdateSql, [
          tenantUuid,
          input.requestBody.jobId
        ]);

        if (!jobResult.rows[0]) {
          throw dependencies.createAuthorizationError(404, "idp_directory_sync_job_not_found");
        }

        const job = await workerIdpDirectorySyncJobFromOperationalRow({
          row: jobResult.rows[0],
          tenantExternalKey: input.tenantExternalKey
        });

        if (!job.enabled) {
          throw dependencies.createAuthorizationError(409, "idp_directory_sync_job_paused");
        }

        if (!job.webhookEnabled || !job.webhookSecretConfigured) {
          throw dependencies.createAuthorizationError(409, "idp_directory_webhook_not_configured");
        }

        const deprovisionMissingUsers =
          input.requestBody.deprovisionMissingUsers ?? job.deprovisionMissingUsers;
        const payload = workerIdpDirectoryWebhookPayload({
          deprovisionMissingUsers,
          users: input.requestBody.users
        });
        const secret = await readWorkerIdpDirectoryWebhookSecret({
          client,
          encryptionKey,
          jobId: job.id,
          tenantUuid
        });

        await verifyWorkerIdpDirectoryWebhookSignature({
          createError: (status, code) => dependencies.createAuthorizationError(status, code),
          payload,
          secret,
          signature: input.requestBody.signature,
          timestamp: input.requestBody.timestamp
        });
        await dependencies.enforceRateLimit({
          client,
          config: input.rateLimitConfig,
          now: input.now,
          operation: "idp-directory-webhook",
          request: input.request,
          tenantExternalKey: input.tenantExternalKey
        });

        const authority = workerIdpDirectoryWebhookAuthority(job);
        const replayKey = await workerIdpDirectoryWebhookReplayKey({
          jobId: job.id,
          payload,
          signature: input.requestBody.signature,
          timestamp: input.requestBody.timestamp
        });
        const replayResult = await client.query(idpDirectoryWebhookEventByReplayKeyForUpdateSql, [
          tenantUuid,
          job.id,
          replayKey
        ]);

        if (replayResult.rows[0]) {
          const replayEvent = await workerIdpDirectoryEventFromOperationalRow({
            row: replayResult.rows[0],
            tenantExternalKey: input.tenantExternalKey
          });

          if (!replayEvent.syncRunId) {
            throw dependencies.createAuthorizationError(
              409,
              "idp_directory_webhook_replay_already_processing"
            );
          }

          const runResult = await client.query(idpDirectorySyncRunForUpdateSql, [
            tenantUuid,
            replayEvent.syncRunId
          ]);

          if (!runResult.rows[0]) {
            throw dependencies.createAuthorizationError(409, "idp_directory_webhook_replay_run_missing");
          }

          const syncRun = await workerIdpDirectorySyncRunFromOperationalRow({
            row: runResult.rows[0],
            tenantExternalKey: input.tenantExternalKey
          });

          await dependencies.appendAuditLogEntry({
            action: "idp.directory_event.replay_ignored",
            authority,
            client,
            createdAt: input.now,
            entityId: replayEvent.id,
            entityType: "idp_directory_event",
            metadata: {
              jobId: replayEvent.jobId,
              replayKey: replayEvent.webhookReplayKey ?? null,
              status: replayEvent.status,
              syncRunId: replayEvent.syncRunId ?? null
            },
            request: input.request,
            requestId: input.requestId,
            tenantExternalKey: input.tenantExternalKey,
            tenantUuid
          });

          return {
            event: replayEvent,
            job,
            replayed: true,
            syncRun
          };
        }

        const queuedEvent = await buildWorkerIdpDirectoryEvent({
          deprovisionMissingUsers,
          job,
          now: input.now,
          tenantExternalKey: input.tenantExternalKey,
          trigger: "webhook",
          users: input.requestBody.users,
          webhookReplayKey: replayKey,
          webhookTimestamp: input.requestBody.timestamp
        });

        await dependencies.upsertOperationalRecord({
          client,
          record: workerIdpDirectoryEventRecordWrite({
            event: queuedEvent,
            occurredAt: queuedEvent.createdAt
          }),
          tenantUuid
        });
        await dependencies.appendAuditLogEntry({
          action: "idp.directory_event.queued",
          authority,
          client,
          createdAt: input.now,
          entityId: queuedEvent.id,
          entityType: "idp_directory_event",
          metadata: workerIdpDirectoryEventQueuedAuditMetadata(queuedEvent),
          request: input.request,
          requestId: input.requestId,
          tenantExternalKey: input.tenantExternalKey,
          tenantUuid
        });

        const processingEvent = markWorkerIdpDirectoryEventProcessing(queuedEvent, input.now);

        await dependencies.upsertOperationalRecord({
          client,
          record: workerIdpDirectoryEventRecordWrite({
            event: processingEvent,
            occurredAt: processingEvent.updatedAt
          }),
          tenantUuid
        });

        const syncRun = await runWorkerIdpDirectorySyncInTransaction({
          authority,
          client,
          now: input.now,
          request: input.request,
          requestBody: {
            adapter: job.adapter,
            deprovisionMissingUsers: processingEvent.deprovisionMissingUsers,
            jobId: job.id,
            mode: job.mode,
            providerName: job.providerName,
            trigger: "webhook",
            users: processingEvent.users
          },
          requestId: input.requestId,
          tenantExternalKey: input.tenantExternalKey,
          tenantUuid
        });
        const updatedJob = workerIdpDirectorySyncJobAfterRun({
          job,
          now: input.now,
          run: syncRun
        });

        await dependencies.upsertOperationalRecord({
          client,
          record: workerIdpDirectorySyncJobRecordWrite({
            job: updatedJob,
            occurredAt: updatedJob.updatedAt
          }),
          tenantUuid
        });

        const finalizedEvent = finalizeWorkerIdpDirectoryEvent({
          event: processingEvent,
          now: input.now,
          run: syncRun
        });

        await dependencies.upsertOperationalRecord({
          client,
          record: workerIdpDirectoryEventRecordWrite({
            event: finalizedEvent,
            occurredAt: finalizedEvent.updatedAt
          }),
          tenantUuid
        });
        await dependencies.appendAuditLogEntry({
          action: "idp.directory_sync.webhook_received",
          authority,
          client,
          createdAt: input.now,
          entityId: job.id,
          entityType: "idp_directory_sync_job",
          metadata: {
            errors: syncRun.summary.errors,
            providerName: syncRun.providerName,
            status: syncRun.status,
            syncRunId: syncRun.id,
            usersSeen: syncRun.summary.usersSeen
          },
          request: input.request,
          requestId: input.requestId,
          tenantExternalKey: input.tenantExternalKey,
          tenantUuid
        });

        return {
          event: finalizedEvent,
          job: updatedJob,
          replayed: false,
          syncRun
        };
      }
    });
  }

  async function runIdpDirectoryEventRetryInPostgres(input: {
    audience: string;
    config: Config;
    connectionString: string;
    createPostgresClient(connectionString: string): PostgresClientLike;
    now: Date;
    request: Request;
    requestBody: WorkerRetryIdpDirectoryEventInput;
    requestId: string;
    tenantExternalKey: string;
  }): Promise<{
    event: WorkerIdentityProviderDirectoryEvent;
    job: WorkerIdentityProviderDirectorySyncJob;
    syncRun: WorkerIdentityProviderDirectorySyncRun;
  }> {
    const sessionProof = dependencies.requiredSessionProof(input.request);
    const tenantUuid = await dependencies.tenantExternalKeyToUuid("enterprise_tenant", input.tenantExternalKey);

    return withWorkerPostgresTransaction({
      serviceName: dependencies.serviceName,
      beginStatement: "BEGIN ISOLATION LEVEL SERIALIZABLE",
      clientEndError: "idp_directory_event_retry_write_model_client_end_failed",
      connectionString: input.connectionString,
      createPostgresClient: input.createPostgresClient,
      rollbackError: "idp_directory_event_retry_write_model_rollback_failed",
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

        const eventResult = await client.query(idpDirectoryEventForUpdateSql, [
          tenantUuid,
          input.requestBody.eventId
        ]);

        if (!eventResult.rows[0]) {
          throw dependencies.createAuthorizationError(404, "idp_directory_event_not_found");
        }

        const event = await workerIdpDirectoryEventFromOperationalRow({
          row: eventResult.rows[0],
          tenantExternalKey: input.tenantExternalKey
        });

        if (event.status === "completed") {
          throw dependencies.createAuthorizationError(409, "idp_directory_event_completed");
        }

        const jobResult = await client.query(idpDirectorySyncJobForUpdateSql, [
          tenantUuid,
          event.jobId
        ]);

        if (!jobResult.rows[0]) {
          throw dependencies.createAuthorizationError(404, "idp_directory_sync_job_not_found");
        }

        const job = await workerIdpDirectorySyncJobFromOperationalRow({
          row: jobResult.rows[0],
          tenantExternalKey: input.tenantExternalKey
        });

        if (!job.enabled) {
          throw dependencies.createAuthorizationError(409, "idp_directory_sync_job_paused");
        }

        const processingEvent = markWorkerIdpDirectoryEventProcessing(event, input.now);

        await dependencies.upsertOperationalRecord({
          client,
          record: workerIdpDirectoryEventRecordWrite({
            event: processingEvent,
            occurredAt: processingEvent.updatedAt
          }),
          tenantUuid
        });

        if (processingEvent.attempts > 1) {
          await dependencies.appendAuditLogEntry({
            action: "idp.directory_event.retried",
            authority,
            client,
            createdAt: input.now,
            entityId: processingEvent.id,
            entityType: "idp_directory_event",
            metadata: workerIdpDirectoryEventRetriedAuditMetadata(processingEvent),
            request: input.request,
            requestId: input.requestId,
            tenantExternalKey: input.tenantExternalKey,
            tenantUuid
          });
        }

        const syncRun = await runWorkerIdpDirectorySyncInTransaction({
          authority,
          client,
          now: input.now,
          request: input.request,
          requestBody: {
            adapter: processingEvent.adapter,
            deprovisionMissingUsers: processingEvent.deprovisionMissingUsers,
            jobId: processingEvent.jobId,
            mode: processingEvent.mode,
            providerName: processingEvent.providerName,
            trigger: processingEvent.trigger,
            users: processingEvent.users
          },
          requestId: input.requestId,
          tenantExternalKey: input.tenantExternalKey,
          tenantUuid
        });
        const updatedJob = workerIdpDirectorySyncJobAfterRun({
          job,
          now: input.now,
          run: syncRun
        });

        await dependencies.upsertOperationalRecord({
          client,
          record: workerIdpDirectorySyncJobRecordWrite({
            job: updatedJob,
            occurredAt: updatedJob.updatedAt
          }),
          tenantUuid
        });

        const finalizedEvent = finalizeWorkerIdpDirectoryEvent({
          event: processingEvent,
          now: input.now,
          run: syncRun
        });

        await dependencies.upsertOperationalRecord({
          client,
          record: workerIdpDirectoryEventRecordWrite({
            event: finalizedEvent,
            occurredAt: finalizedEvent.updatedAt
          }),
          tenantUuid
        });

        return {
          event: finalizedEvent,
          job: updatedJob,
          syncRun
        };
      }
    });
  }

  async function hardenIdpDirectoryReadinessInPostgres(input: {
    audience: string;
    config: Config;
    connectionString: string;
    createPostgresClient(connectionString: string): PostgresClientLike;
    now: Date;
    request: Request;
    requestBody: WorkerHardenIdpDirectoryReadinessInput;
    requestId: string;
    tenantExternalKey: string;
  }): Promise<WorkerHardenIdpDirectoryReadinessResult> {
    const sessionProof = dependencies.requiredSessionProof(input.request);
    const tenantUuid = await dependencies.tenantExternalKeyToUuid("enterprise_tenant", input.tenantExternalKey);
    return withWorkerPostgresTransaction({
      serviceName: dependencies.serviceName,
      beginStatement: "BEGIN ISOLATION LEVEL SERIALIZABLE",
      clientEndError: "idp_directory_hardening_write_model_client_end_failed",
      connectionString: input.connectionString,
      createPostgresClient: input.createPostgresClient,
      rollbackError: "idp_directory_hardening_write_model_rollback_failed",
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

        const tenantResult = await client.query(dependencies.ssoConfigurationForUpdateSql, [
          tenantUuid,
          input.tenantExternalKey
        ]);

        if (!tenantResult.rows[0]) {
          throw dependencies.createAuthorizationError(503, "tenant_identity_configuration_missing");
        }

        const securityPolicy = dependencies.tenantSecurityPolicyFromRow(tenantResult.rows[0]);
        const sso = dependencies.workerSsoConfigurationOrDefault(tenantResult.rows[0]);
        const organizationUnit = await dependencies.resolveWorkerSsoReadinessOrganizationUnit({
          client,
          organizationUnitId: input.requestBody.organizationUnitId,
          tenantUuid
        });
        const staffResult = await client.query(idpDirectoryHardeningStaffForUpdateSql, [
          tenantUuid
        ]);
        const providerName =
          input.requestBody.providerName?.trim() ||
          `${sso.provider} SCIM`;
        const adapter =
          input.requestBody.adapter ??
          workerIdpDirectoryAdapterFromProviderName(providerName);
        const staffEmailDomain =
          input.requestBody.staffEmailDomain ??
          securityPolicy.allowedEmailDomains[0] ??
          "northview.edu";
        const adminGroup = input.requestBody.adminGroup ?? "northview-admins";
        const users = workerIdpDirectoryHardeningUsers({
          adminGroup,
          organizationUnit,
          staffEmailDomain,
          staffRows: staffResult.rows
        });
        const existingEmails = new Set(
          staffResult.rows
            .map(workerIdpDirectoryStaffRowEmail)
            .filter((email): email is string => Boolean(email))
        );
        const nowIso = input.now.toISOString();
        const dryRun = buildWorkerIdpDirectorySyncRun({
          authority,
          existingEmails,
          mode: "dry_run",
          nowIso,
          providerName,
          tenantExternalKey: input.tenantExternalKey,
          users
        });
        const applyRun = buildWorkerIdpDirectorySyncRun({
          authority,
          existingEmails,
          mode: "apply",
          nowIso,
          providerName,
          tenantExternalKey: input.tenantExternalKey,
          users
        });

        for (const run of [dryRun, applyRun]) {
          await dependencies.upsertOperationalRecord({
            client,
            organizationUnitUuid: organizationUnit?.uuid ?? null,
            record: workerIdpDirectorySyncRunRecordWrite({
              occurredAt: nowIso,
              run
            }),
            tenantUuid
          });
          await dependencies.appendAuditLogEntry({
            action: "idp.directory_sync.run",
            authority,
            client,
            createdAt: input.now,
            entityId: run.id,
            entityType: "idp_directory_sync",
            metadata: {
              ...workerIdpDirectorySyncRunAuditMetadata(run),
              adapter
            },
            request: input.request,
            requestId: input.requestId,
            tenantExternalKey: input.tenantExternalKey,
            tenantUuid
          });
        }

        const idpDirectoryResult = await client.query(dependencies.idpDirectoryReadinessSql, [
          tenantUuid,
          [...idpDirectoryReadinessRecordTypes]
        ]);
        const idpDirectoryReadiness = await dependencies.buildIdpDirectoryReadinessSummaryFromPostgres({
          rows: idpDirectoryResult.rows,
          tenantExternalKey: input.tenantExternalKey
        });
        const evidencePackets = await dependencies.readPolicyReadinessEvidencePacketsInTransaction({
          authority,
          client,
          tenantExternalKey: input.tenantExternalKey,
          tenantUuid
        });

        return {
          applyRun,
          dryRun,
          idpDirectoryReadiness,
          procurementReadiness: evidencePackets.procurementReadiness
        };
      }
    });
  }

  return {
    hardenIdpDirectoryReadinessInPostgres,
    runIdpDirectoryEventRetryInPostgres,
    runIdpDirectorySyncInPostgres,
    runIdpDirectorySyncJobInPostgres,
    runIdpDirectoryWebhookInPostgres,
    upsertIdpDirectorySyncJobInPostgres
  };
}
