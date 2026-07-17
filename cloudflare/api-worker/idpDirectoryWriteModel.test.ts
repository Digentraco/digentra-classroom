import { describe, expect, it, vi } from "vitest";
import {
  createIdpDirectoryWriteModel,
  type EnterpriseSession,
  type IdpDirectoryReadinessRow,
  type IdpDirectoryWriteModelDependencies,
  type TenantSecurityPolicy,
  type WorkerIdentityProviderDirectorySyncJob,
  type WorkerIdentityProviderDirectorySyncRun,
  type WorkerIdpDirectoryUserRow,
  type WorkerPlanUsageSnapshot,
  type EnterpriseRole,
  type UsageOperationalRecordRow,
  type WorkerIdpDirectoryAdapter,
  type WorkerRunIdpDirectoryWebhookInput,
  type WorkerRosterSyncFrequency,
  type WorkerSsoClaimsEvaluationResult,
  type WorkerSsoConfiguration
} from "./idpDirectoryWriteModel";
import type { PostgresClientLike, PostgresQueryResult } from "./postgresTransaction";
import type { QueryResultRow } from "pg";
import { encryptWorkerSecret } from "./secretPrimitives";
import { hexBytes, hmacSha256 } from "./webhookPrimitives";
import { sha256Hex } from "./cryptoPrimitives";
import type { WorkerSsoClaimMappingLike } from "./ssoClaimEvaluationPrimitives";

type QueryCall = {
  text: string;
  values?: readonly unknown[];
};

type TestConfig = {
  sessionTokenAudience: string;
};

class TestAuthorizationError extends Error {
  constructor(
    public readonly status: 400 | 401 | 403 | 404 | 409 | 429 | 503,
    public readonly code: string
  ) {
    super(code);
    this.name = "TestAuthorizationError";
  }
}

const now = new Date("2024-01-01T00:00:00.000Z");
const tenantUuid = "11111111-1111-1111-1111-111111111111";
const tenantExternalKey = "tenant_northview";
const userExternalKey = "admin_001";
const webhookSecretEncryptionKey = "test-encryption-key-0123456789ab";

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
const ssoConfigurationForUpdateSql = "SSO_CONFIGURATION_FOR_UPDATE_SQL";
const idpDirectoryReadinessSql = "IDP_DIRECTORY_READINESS_SQL";
const usageReportPlanUsageSql = "USAGE_REPORT_PLAN_USAGE_SQL";
const userRolesDeleteSql = "USER_ROLES_DELETE_SQL";
const userRolesInsertSql = "USER_ROLES_INSERT_SQL";
const userDeprovisionUpdateSql = "USER_DEPROVISION_UPDATE_SQL";
const userDeprovisionSessionsRevokeSql = "USER_DEPROVISION_SESSIONS_REVOKE_SQL";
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
  \$1::uuid,
  \$2::uuid,
  \$3,
  'active',
  \$4,
  \$5,
  1,
  \$6::timestamptz,
  \$6::timestamptz,
  \$6::timestamptz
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

function authority(overrides: Record<string, unknown> = {}) {
  return {
    expiresAt: now.toISOString(),
    externalKey: "session_proof_001",
    organizationUnitId: "ou_001",
    organizationUnitName: "Northview High",
    roles: ["school_admin"],
    userExternalKey,
    userName: "Ada Admin",
    userUuid: "22222222-2222-2222-2222-222222222222",
    ...overrides
  };
}

function syncJob(overrides: Partial<WorkerIdentityProviderDirectorySyncJob> = {}): WorkerIdentityProviderDirectorySyncJob {
  return {
    adapter: "generic_scim",
    deprovisionMissingUsers: false,
    enabled: true,
    frequency: "manual",
    id: "idp_sync_job_001",
    mode: "apply",
    providerName: "Test IdP",
    sampleUsers: [
      { email: "ada@northview.edu", groups: [], status: "active" }
    ],
    status: "scheduled",
    tenantId: tenantExternalKey,
    updatedAt: now.toISOString(),
    webhookEnabled: false,
    webhookSecretConfigured: false,
    ...overrides
  };
}

function syncJobRow(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    external_key: "idp_sync_job_001",
    payload: { ...syncJob() },
    payload_integrity_version: "v1",
    payload_sha256: "digest",
    record_type: "idp_directory_sync_job",
    status: "scheduled",
    updated_at: now.toISOString(),
    ...overrides
  };
}

function directoryEvent(overrides: Partial<Record<string, unknown>> = {}): Record<string, unknown> {
  return {
    adapter: "generic_scim",
    attempts: 1,
    createdAt: now.toISOString(),
    deprovisionMissingUsers: false,
    id: "idp_event_001",
    jobId: "idp_sync_job_001",
    maxAttempts: 5,
    mode: "apply",
    payloadHash: "sha256:abc",
    providerName: "Test IdP",
    status: "processing",
    tenantId: tenantExternalKey,
    trigger: "manual",
    updatedAt: now.toISOString(),
    userCount: 1,
    users: [{ email: "ada@northview.edu", groups: [], status: "active" }],
    ...overrides
  };
}

function eventRow(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    external_key: "idp_event_001",
    payload: directoryEvent(),
    payload_integrity_version: "v1",
    payload_sha256: "digest",
    record_type: "idp_directory_event",
    status: "processing",
    updated_at: now.toISOString(),
    ...overrides
  };
}

function syncRun(overrides: Partial<WorkerIdentityProviderDirectorySyncRun> = {}): WorkerIdentityProviderDirectorySyncRun {
  return {
    createdAt: now.toISOString(),
    id: "idp_sync_run_001",
    issues: [],
    mode: "apply",
    providerName: "Test IdP",
    requestedById: userExternalKey,
    requestedByName: "Ada Admin",
    status: "completed",
    summary: {
      errors: 0,
      sessionsToRevoke: 0,
      skipped: 0,
      staffToCreate: 0,
      staffToDeprovision: 0,
      staffToUpdate: 0,
      usersSeen: 1,
      warnings: 0
    },
    tenantId: tenantExternalKey,
    trigger: "manual",
    ...overrides
  };
}

function securityPolicy(overrides: Partial<TenantSecurityPolicy> = {}): TenantSecurityPolicy {
  return {
    allowStudentSelfAccess: false,
    allowedEmailDomains: ["northview.edu"],
    dataRetentionDays: 365,
    defaultTemplateVisibility: "school",
    legalHoldEnabled: false,
    requireApprovalBeforeSharing: true,
    ...overrides
  };
}

function planUsageSnapshot(overrides: Partial<WorkerPlanUsageSnapshot> = {}): WorkerPlanUsageSnapshot {
  return {
    organizationUsage: [],
    studentLimit: 500,
    studentsUsed: 0,
    teacherSeatLimit: 50,
    teacherSeatsUsed: 0,
    ...overrides
  };
}

function enterpriseSession(overrides: Partial<EnterpriseSession> = {}): EnterpriseSession {
  return {
    createdAt: now.toISOString(),
    deviceName: "Chrome on macOS",
    expiresAt: new Date(now.getTime() + 3600_000).toISOString(),
    id: "session_001",
    ipAddress: "10.0.0.1",
    lastSeenAt: now.toISOString(),
    roles: ["teacher"],
    status: "active",
    tenantId: tenantExternalKey,
    userId: "teacher_ext_001",
    userName: "Teacher One",
    ...overrides
  };
}

type FakeClientOptions = {
  eventRow?: Record<string, unknown> | null;
  onQuery?(call: QueryCall): void;
  replayEventRow?: Record<string, unknown> | null;
  staffRows?: Record<string, unknown>[];
  syncJobRow?: Record<string, unknown> | null;
  syncRunRow?: Record<string, unknown> | null;
  throwOn?: {
    activeSessionsQuery?: boolean;
    hardeningStaffQuery?: boolean;
    ssoConfigQuery?: boolean;
    staffQuery?: boolean;
  };
  webhookSecretRow?: Record<string, unknown> | null;
};

function createFakeClient(options: FakeClientOptions = {}) {
  const queries: QueryCall[] = [];

  return {
    queries,
    async connect() {
      return undefined;
    },
    async end() {
      return undefined;
    },
    async query(text: string, values?: readonly unknown[]): Promise<PostgresQueryResult> {
      const call = { text, values };
      queries.push(call);
      options.onQuery?.(call);

      if (text === "BEGIN" || text === "BEGIN ISOLATION LEVEL SERIALIZABLE" || text === "COMMIT" || text === "ROLLBACK") {
        return { rows: [] };
      }

      if (text === "SELECT set_config('app.tenant_id', $1, true)") {
        return { rows: [] };
      }

      if (text === idpDirectorySyncJobForUpdateSql) {
        return { rows: options.syncJobRow === undefined ? [syncJobRow()] : options.syncJobRow ? [options.syncJobRow] : [] };
      }

      if (text === idpDirectoryEventForUpdateSql) {
        return { rows: options.eventRow === undefined ? [eventRow()] : options.eventRow ? [options.eventRow] : [] };
      }

      if (text === idpDirectoryWebhookEventByReplayKeyForUpdateSql) {
        return { rows: options.replayEventRow ? [options.replayEventRow] : [] };
      }

      if (text === idpDirectorySyncRunForUpdateSql) {
        return {
          rows: options.syncRunRow === undefined
            ? [{ external_key: "idp_sync_run_001", payload: syncRun({ appliedAt: now.toISOString() }), payload_integrity_version: "v1", payload_sha256: "digest", record_type: "idp_directory_sync_run", status: "completed", updated_at: now.toISOString() }]
            : options.syncRunRow
              ? [options.syncRunRow]
              : []
        };
      }

      if (text === idpDirectoryWebhookSecretForUpdateSql) {
        return {
          rows: options.webhookSecretRow === undefined
            ? [{ encrypted_secret: "encrypted", encryption_version: 1, secret_sha256: "digest" }]
            : options.webhookSecretRow
              ? [options.webhookSecretRow]
              : []
        };
      }

      if (text === idpDirectoryWebhookSecretUpsertSql) {
        return { rows: [{ id: "webhook_secret_001" }] };
      }

      if (text === ssoConfigurationForUpdateSql) {
        if (options.throwOn?.ssoConfigQuery) {
          throw new Error("sso_config_query_failed");
        }

        return { rows: [{ tenant_external_key: tenantExternalKey }] };
      }

      if (text === idpDirectorySyncStaffForUpdateSql) {
        if (options.throwOn?.staffQuery) {
          throw new Error("staff_query_failed");
        }

        return { rows: options.staffRows ?? [] };
      }

      if (text === idpDirectorySyncActiveSessionsForUpdateSql) {
        if (options.throwOn?.activeSessionsQuery) {
          throw new Error("active_sessions_query_failed");
        }

        return { rows: [] };
      }

      if (text === idpDirectorySyncStaffUpsertSql) {
        return { rows: [{ user_uuid: values?.[0], external_key: values?.[3], email: values?.[4], name: values?.[5] }] };
      }

      if (text === userRolesDeleteSql) {
        return { rows: [] };
      }

      if (text === userRolesInsertSql) {
        const roles = (values?.[4] as string[] | undefined) ?? [];
        return { rows: roles.map((role) => ({ role })) };
      }

      if (text === userDeprovisionUpdateSql) {
        return { rows: [{ external_key: values?.[1] }] };
      }

      if (text === userDeprovisionSessionsRevokeSql) {
        return { rows: [] };
      }

      if (text === usageReportPlanUsageSql) {
        return { rows: [{ external_key: "plan_usage_snapshot" }] };
      }

      if (text === idpDirectoryHardeningStaffForUpdateSql) {
        if (options.throwOn?.hardeningStaffQuery) {
          throw new Error("hardening_staff_query_failed");
        }

        return { rows: options.staffRows ?? [] };
      }

      if (text === idpDirectoryReadinessSql) {
        return { rows: [] };
      }

      throw new Error(`unexpected query: ${text}`);
    }
  } satisfies PostgresClientLike & { queries: QueryCall[] };
}

function createHarness(overrides: Partial<IdpDirectoryWriteModelDependencies<TestConfig>> = {}) {
  const appendAuditLogEntry = vi.fn(async () => undefined);
  const enforceRateLimit = vi.fn(async () => undefined);
  const upsertOperationalRecord = vi.fn(async () => undefined);
  const authorizeWorkerSessionForRoute = vi.fn(async () => authority());
  const tenantSecurityPolicyFromRow = vi.fn(() => securityPolicy());
  const workerSsoConfigurationOrDefault = vi.fn(
    (): WorkerSsoConfiguration => ({ provider: "google" })
  );
  const resolveWorkerSsoReadinessOrganizationUnit = vi.fn(async () => undefined);
  const buildIdpDirectoryReadinessSummaryFromPostgres = vi.fn(async () => ({
    blockedRuns: 0,
    completedRuns: 1,
    deadLetterEvents: 0,
    enabledJobs: 1,
    evidence: [],
    generatedAt: now.toISOString(),
    jobsTotal: 1,
    queuedEvents: 0,
    recommendedActions: [],
    retryingEvents: 0,
    status: "ready" as const,
    syncRunsTotal: 1,
    tenantId: tenantExternalKey,
    webhookConfigured: false
  }));
  const readPolicyReadinessEvidencePacketsInTransaction = vi.fn(async () => ({
    procurementReadiness: {}
  }));
  const nextWorkerRosterSyncRunAt = vi.fn(
    (_frequency: WorkerRosterSyncFrequency, _from: Date) => "2024-01-02T00:00:00.000Z"
  );
  const canonicalWorkerJson = vi.fn((value: unknown) => JSON.stringify(value));
  const resolveWorkerSsoClaimMappingOrganizationUnit = vi.fn(async () => undefined);
  const buildWorkerSsoClaimsEvaluation = vi.fn(
    (): WorkerSsoClaimsEvaluationResult => ({
      allowed: true,
      assignedRoles: ["teacher"]
    })
  );
  const normalizeWorkerStaffRoles = vi.fn((roles: EnterpriseRole[], _allowStudent: boolean) => roles);
  const readWorkerSsoClaimMappingsForEvaluation = vi.fn(
    async () => [] as WorkerSsoClaimMappingLike[]
  );
  const enterpriseSessionFromRow = vi.fn(() => enterpriseSession());
  const planUsageFromRow = vi.fn(async () => planUsageSnapshot());
  const usageOperationalRecordRowFromQueryRow = vi.fn(
    (row: Record<string, unknown>) => row as unknown as UsageOperationalRecordRow
  );
  const assertWorkerInvitationSeatCapacity = vi.fn(() => undefined);
  const userRoleFromRow = vi.fn((row: QueryResultRow) => ((row.role as EnterpriseRole) ?? "teacher"));
  const stringArrayFromPg = vi.fn((value: unknown) => (Array.isArray(value) ? value : []));
  const idpDirectoryReadinessRowFromQueryRow = vi.fn((row: QueryResultRow) => row as unknown as IdpDirectoryReadinessRow);
  const idpDirectoryPayloadFromRow = vi.fn(async (row: IdpDirectoryReadinessRow) => (row as unknown as { payload: Record<string, unknown> }).payload);
  const requiredIsoTimestamp = vi.fn((value: unknown) => String(value));
  const timestampMs = vi.fn((value: unknown) => Date.parse(String(value)));
  const workerIdpDirectoryAdapter = vi.fn((value: unknown) => value as WorkerIdpDirectoryAdapter | undefined);
  const workerIdpDirectoryRequiredProviderName = vi.fn((value: unknown) => String(value));
  const workerIdpDirectorySyncMode = vi.fn((value: unknown) => value as "apply" | "dry_run");
  const workerIdpDirectoryUserRow = vi.fn(
    (value: unknown) => value as WorkerIdpDirectoryUserRow
  );
  const workerRosterSyncFrequency = vi.fn((value: unknown) => value as WorkerRosterSyncFrequency);

  const dependencies: IdpDirectoryWriteModelDependencies<TestConfig> = {
    appendAuditLogEntry,
    assertWorkerInvitationSeatCapacity,
    authorizeWorkerSessionForRoute,
    buildIdpDirectoryReadinessSummaryFromPostgres,
    buildWorkerSsoClaimsEvaluation,
    canonicalWorkerJson,
    createAuthorizationError(status, code) {
      return new TestAuthorizationError(status, code);
    },
    enforceRateLimit,
    enterpriseSessionFromRow,
    idpDirectoryPayloadFromRow,
    idpDirectoryReadinessRowFromQueryRow,
    idpDirectoryReadinessSql,
    nextWorkerRosterSyncRunAt,
    normalizeWorkerStaffRoles,
    planUsageFromRow,
    readPolicyReadinessEvidencePacketsInTransaction,
    readWorkerSsoClaimMappingsForEvaluation,
    requiredIsoTimestamp,
    requiredSessionProof: () => "session_proof_001",
    resolveWorkerSsoClaimMappingOrganizationUnit,
    resolveWorkerSsoReadinessOrganizationUnit,
    serviceName: "idp-directory-write-model-test",
    ssoConfigurationForUpdateSql,
    stringArrayFromPg,
    tenantExternalKeyToUuid: async () => tenantUuid,
    tenantSecurityPolicyFromRow,
    timestampMs,
    upsertOperationalRecord,
    usageOperationalRecordRowFromQueryRow,
    usageReportPlanUsageSql,
    userDeprovisionSessionsRevokeSql,
    userDeprovisionUpdateSql,
    userRoleFromRow,
    userRolesDeleteSql,
    userRolesInsertSql,
    workerIdpDirectoryAdapter,
    workerIdpDirectoryRequiredProviderName,
    workerIdpDirectorySyncMode,
    workerIdpDirectoryUserRow,
    workerRosterSyncFrequency,
    workerSsoConfigurationOrDefault,
    ...overrides
  };

  return dependencies as IdpDirectoryWriteModelDependencies<TestConfig> & {
    appendAuditLogEntry: typeof appendAuditLogEntry;
    authorizeWorkerSessionForRoute: typeof authorizeWorkerSessionForRoute;
    enforceRateLimit: typeof enforceRateLimit;
    upsertOperationalRecord: typeof upsertOperationalRecord;
  };
}

function baseInput<T extends Record<string, unknown>>(overrides: T = {} as T) {
  return {
    audience: "digentra-classroom-api",
    config: { sessionTokenAudience: "digentra-classroom-api" },
    connectionString: "postgres://user:secret-password@host/db",
    createPostgresClient: vi.fn(),
    now,
    request: new Request("https://worker.test/api/enterprise/security/idp-directory-sync", { method: "POST" }),
    rateLimitConfig: {
      workerAppRateLimitMax: 100,
      workerAppRateLimitStore: "postgres" as const,
      workerAppRateLimitWindowMs: 60_000
    },
    requestId: "req_001",
    tenantExternalKey,
    ...overrides
  };
}

const webhookPlaintextSecret = "test-webhook-secret-value-0123456789";

async function validWebhookFixture(overrides: {
  deprovisionMissingUsers?: boolean;
  timestamp?: string;
  users?: WorkerIdpDirectoryUserRow[];
} = {}) {
  // assertWebhookTimestampInsideReplayWindow compares against real Date.now(), not the fixed test `now`.
  const timestamp = overrides.timestamp ?? new Date().toISOString();
  const users = overrides.users ?? [{ email: "ada@northview.edu", groups: [], status: "active" as const }];
  const deprovisionMissingUsers = overrides.deprovisionMissingUsers ?? false;
  const payload = JSON.stringify({ deprovisionMissingUsers, users });
  const signature = hexBytes(await hmacSha256(webhookPlaintextSecret, `${timestamp}.${payload}`));
  const encryptedSecret = await encryptWorkerSecret({
    encryptionKey: webhookSecretEncryptionKey,
    secret: webhookPlaintextSecret
  });

  const secretSha256 = `sha256:${await sha256Hex(webhookPlaintextSecret)}`;

  return {
    encryptedSecret,
    secretSha256,
    requestBody: {
      deprovisionMissingUsers: overrides.deprovisionMissingUsers,
      jobId: "idp_sync_job_001",
      signature,
      timestamp,
      users
    } satisfies WorkerRunIdpDirectoryWebhookInput
  };
}

function createSequenceTracker() {
  const sequence: string[] = [];

  return {
    sequence,
    mark(label: string) {
      sequence.push(label);
    }
  };
}

describe("upsertIdpDirectorySyncJobInPostgres", () => {
  function jobInput(overrides: Record<string, unknown> = {}) {
    return {
      enabled: true,
      frequency: "manual" as const,
      mode: "apply" as const,
      providerName: "Test IdP",
      sampleUsers: [{ email: "ada@northview.edu", groups: [], status: "active" as const }],
      ...overrides
    };
  }

  it("runs RLS set_config as the first query", async () => {
    const client = createFakeClient();
    const harness = createHarness();
    const model = createIdpDirectoryWriteModel(harness);

    await model.upsertIdpDirectorySyncJobInPostgres(
      baseInput({ createPostgresClient: () => client, requestBody: jobInput() })
    );

    expect(client.queries[1]?.text).toBe("SELECT set_config('app.tenant_id', $1, true)");
    expect(client.queries[1]?.values).toEqual([tenantUuid]);
  });

  it("authorizes with security.manage before any mutating statement", async () => {
    const client = createFakeClient();
    const harness = createHarness();
    const model = createIdpDirectoryWriteModel(harness);

    await model.upsertIdpDirectorySyncJobInPostgres(
      baseInput({ createPostgresClient: () => client, requestBody: jobInput() })
    );

    expect(harness.authorizeWorkerSessionForRoute).toHaveBeenCalledWith(
      expect.objectContaining({ permission: "security.manage" })
    );
  });

  it("creates a new job (no id) without querying for an existing job", async () => {
    const client = createFakeClient();
    const harness = createHarness();
    const model = createIdpDirectoryWriteModel(harness);

    const result = await model.upsertIdpDirectorySyncJobInPostgres(
      baseInput({ createPostgresClient: () => client, requestBody: jobInput() })
    );

    expect(result.status).toBe("scheduled");
    expect(client.queries.map((query) => query.text)).not.toContain(idpDirectorySyncJobForUpdateSql);
    expect(harness.upsertOperationalRecord).toHaveBeenCalledTimes(1);
    expect(harness.appendAuditLogEntry).toHaveBeenCalledTimes(1);
    expect(harness.appendAuditLogEntry).toHaveBeenCalledWith(
      expect.objectContaining({ action: "idp.directory_sync.scheduled" })
    );
    expect(client.queries.map((query) => query.text)).toContain("COMMIT");
  });

  it("updates an existing job when an id is provided and found", async () => {
    const client = createFakeClient();
    const harness = createHarness();
    const model = createIdpDirectoryWriteModel(harness);

    const result = await model.upsertIdpDirectorySyncJobInPostgres(
      baseInput({
        createPostgresClient: () => client,
        requestBody: jobInput({ id: "idp_sync_job_001", providerName: "Updated IdP" })
      })
    );

    expect(result.id).toBe("idp_sync_job_001");
    expect(client.queries.map((query) => query.text)).toContain(idpDirectorySyncJobForUpdateSql);
  });

  it("rejects with idp_directory_sync_job_not_found when an id is provided but no row exists, and rolls back", async () => {
    const client = createFakeClient({ syncJobRow: null });
    const harness = createHarness();
    const model = createIdpDirectoryWriteModel(harness);

    await expect(
      model.upsertIdpDirectorySyncJobInPostgres(
        baseInput({ createPostgresClient: () => client, requestBody: jobInput({ id: "missing" }) })
      )
    ).rejects.toMatchObject({ status: 404, code: "idp_directory_sync_job_not_found" });
    expect(client.queries.map((query) => query.text)).toContain("ROLLBACK");
  });

  it("stores an encrypted webhook secret when webhookSecret is provided", async () => {
    const client = createFakeClient();
    const harness = createHarness();
    const model = createIdpDirectoryWriteModel(harness);

    await model.upsertIdpDirectorySyncJobInPostgres(
      baseInput({
        createPostgresClient: () => client,
        requestBody: jobInput({ webhookSecret: "a-valid-webhook-secret-1234" }),
        webhookSecretEncryptionKey
      })
    );

    expect(client.queries.map((query) => query.text)).toContain(idpDirectoryWebhookSecretUpsertSql);
  });

  it("rejects when webhookSecret is provided but no encryption key is configured", async () => {
    const client = createFakeClient();
    const harness = createHarness();
    const model = createIdpDirectoryWriteModel(harness);

    await expect(
      model.upsertIdpDirectorySyncJobInPostgres(
        baseInput({
          createPostgresClient: () => client,
          requestBody: jobInput({ webhookSecret: "a-valid-webhook-secret-1234" })
        })
      )
    ).rejects.toThrow();
    expect(client.queries).toHaveLength(0);
  });

  it("never leaks the connection string when authorization fails", async () => {
    const client = createFakeClient();
    const harness = createHarness({
      authorizeWorkerSessionForRoute: vi.fn(async () => {
        throw new TestAuthorizationError(401, "session_invalid");
      })
    });
    const model = createIdpDirectoryWriteModel(harness);

    await expect(
      model.upsertIdpDirectorySyncJobInPostgres(
        baseInput({
          connectionString: "postgres://user:super-secret-password@host/db",
          createPostgresClient: () => client,
          requestBody: jobInput()
        })
      )
    ).rejects.toSatisfy((error: unknown) => {
      const message = error instanceof Error ? error.message : String(error);
      return !message.includes("super-secret-password");
    });
  });

  it("rolls back when authorization fails", async () => {
    const client = createFakeClient();
    const harness = createHarness({
      authorizeWorkerSessionForRoute: vi.fn(async () => {
        throw new TestAuthorizationError(401, "session_invalid");
      })
    });
    const model = createIdpDirectoryWriteModel(harness);

    await expect(
      model.upsertIdpDirectorySyncJobInPostgres(
        baseInput({ createPostgresClient: () => client, requestBody: jobInput() })
      )
    ).rejects.toThrow();
    expect(client.queries.map((query) => query.text)).toContain("ROLLBACK");
  });

  it("rolls back when the operational record upsert throws", async () => {
    const client = createFakeClient();
    const harness = createHarness({
      upsertOperationalRecord: vi.fn(async () => {
        throw new Error("upsert_operational_record_failed");
      })
    });
    const model = createIdpDirectoryWriteModel(harness);

    await expect(
      model.upsertIdpDirectorySyncJobInPostgres(
        baseInput({ createPostgresClient: () => client, requestBody: jobInput() })
      )
    ).rejects.toThrow("upsert_operational_record_failed");
    expect(client.queries.map((query) => query.text)).toContain("ROLLBACK");
  });

  it("rolls back when appendAuditLogEntry throws", async () => {
    const client = createFakeClient();
    const harness = createHarness({
      appendAuditLogEntry: vi.fn(async () => {
        throw new Error("append_audit_log_failed");
      })
    });
    const model = createIdpDirectoryWriteModel(harness);

    await expect(
      model.upsertIdpDirectorySyncJobInPostgres(
        baseInput({ createPostgresClient: () => client, requestBody: jobInput() })
      )
    ).rejects.toThrow("append_audit_log_failed");
    expect(client.queries.map((query) => query.text)).toContain("ROLLBACK");
  });

  it("rolls back when tenantExternalKeyToUuid throws", async () => {
    const client = createFakeClient();
    const harness = createHarness({
      tenantExternalKeyToUuid: vi.fn(async () => {
        throw new Error("tenant_lookup_failed");
      })
    });
    const model = createIdpDirectoryWriteModel(harness);

    await expect(
      model.upsertIdpDirectorySyncJobInPostgres(
        baseInput({ createPostgresClient: () => client, requestBody: jobInput() })
      )
    ).rejects.toThrow("tenant_lookup_failed");
    expect(client.queries).toHaveLength(0);
  });

  it("propagates requiredSessionProof failures before opening a transaction", async () => {
    const client = createFakeClient();
    const harness = createHarness({
      requiredSessionProof: vi.fn(() => {
        throw new TestAuthorizationError(401, "session_proof_missing");
      })
    });
    const model = createIdpDirectoryWriteModel(harness);

    await expect(
      model.upsertIdpDirectorySyncJobInPostgres(
        baseInput({ createPostgresClient: () => client, requestBody: jobInput() })
      )
    ).rejects.toMatchObject({ status: 401, code: "session_proof_missing" });
    expect(client.queries).toHaveLength(0);
  });

  it("runs the full sequence of queries and dependency calls in the exact expected order (update path)", async () => {
    const tracker = createSequenceTracker();
    const client = createFakeClient();
    const trackedClient: PostgresClientLike & { queries: QueryCall[] } = {
      ...client,
      async query(text: string, values?: readonly unknown[]) {
        tracker.mark(`query:${text.slice(0, 45)}`);
        return client.query(text, values);
      }
    };
    const harness = createHarness({
      authorizeWorkerSessionForRoute: vi.fn(async () => {
        tracker.mark("authorizeWorkerSessionForRoute");
        return authority();
      }),
      upsertOperationalRecord: vi.fn(async () => {
        tracker.mark("upsertOperationalRecord");
      }),
      appendAuditLogEntry: vi.fn(async () => {
        tracker.mark("appendAuditLogEntry");
      })
    });
    const model = createIdpDirectoryWriteModel(harness);

    await model.upsertIdpDirectorySyncJobInPostgres(
      baseInput({ createPostgresClient: () => trackedClient, requestBody: jobInput({ id: "idp_sync_job_001" }) })
    );

    expect(tracker.sequence).toEqual([
      "query:BEGIN ISOLATION LEVEL SERIALIZABLE",
      "query:SELECT set_config('app.tenant_id', $1, true)",
      "authorizeWorkerSessionForRoute",
      "query:\nSELECT records.external_key, records.record_",
      "upsertOperationalRecord",
      "appendAuditLogEntry",
      "query:COMMIT"
    ]);
  });
});

describe("runIdpDirectoryEventRetryInPostgres", () => {
  it("runs RLS set_config as the first query", async () => {
    const client = createFakeClient();
    const harness = createHarness();
    const model = createIdpDirectoryWriteModel(harness);

    await model.runIdpDirectoryEventRetryInPostgres(
      baseInput({ createPostgresClient: () => client, requestBody: { eventId: "idp_event_001" } })
    );

    expect(client.queries[1]?.text).toBe("SELECT set_config('app.tenant_id', $1, true)");
    expect(client.queries[1]?.values).toEqual([tenantUuid]);
  });

  it("authorizes with security.manage before any mutating statement", async () => {
    const client = createFakeClient();
    const harness = createHarness();
    const model = createIdpDirectoryWriteModel(harness);

    await model.runIdpDirectoryEventRetryInPostgres(
      baseInput({ createPostgresClient: () => client, requestBody: { eventId: "idp_event_001" } })
    );

    expect(harness.authorizeWorkerSessionForRoute).toHaveBeenCalledWith(
      expect.objectContaining({ permission: "security.manage" })
    );
  });

  it("retries the event, updates the job, and returns the finalized event", async () => {
    const client = createFakeClient();
    const harness = createHarness();
    const model = createIdpDirectoryWriteModel(harness);

    const result = await model.runIdpDirectoryEventRetryInPostgres(
      baseInput({ createPostgresClient: () => client, requestBody: { eventId: "idp_event_001" } })
    );

    expect(result.job.id).toBe("idp_sync_job_001");
    // event -> processing, syncRun write (inside runWorkerIdpDirectorySyncInTransaction), job update, finalized event.
    expect(harness.upsertOperationalRecord).toHaveBeenCalledTimes(4);
    expect(client.queries.map((query) => query.text)).toContain("COMMIT");
  });

  it("appends a retried audit entry only when attempts > 1 (post-increment)", async () => {
    const client = createFakeClient({ eventRow: eventRow({ payload: directoryEvent({ attempts: 0 }) }) });
    const harness = createHarness();
    const model = createIdpDirectoryWriteModel(harness);

    await model.runIdpDirectoryEventRetryInPostgres(
      baseInput({ createPostgresClient: () => client, requestBody: { eventId: "idp_event_001" } })
    );

    expect(harness.appendAuditLogEntry).not.toHaveBeenCalledWith(
      expect.objectContaining({ action: "idp.directory_event.retried" })
    );
  });

  it("rejects with idp_directory_event_not_found when no row is returned, and rolls back", async () => {
    const client = createFakeClient({ eventRow: null });
    const harness = createHarness();
    const model = createIdpDirectoryWriteModel(harness);

    await expect(
      model.runIdpDirectoryEventRetryInPostgres(
        baseInput({ createPostgresClient: () => client, requestBody: { eventId: "missing" } })
      )
    ).rejects.toMatchObject({ status: 404, code: "idp_directory_event_not_found" });
    expect(client.queries.map((query) => query.text)).toContain("ROLLBACK");
  });

  it("rejects with idp_directory_event_completed when the event is already completed, and rolls back", async () => {
    const client = createFakeClient({
      eventRow: eventRow({
        status: "completed",
        payload: directoryEvent({ completedAt: now.toISOString(), status: "completed", syncRunId: "idp_sync_run_001" })
      })
    });
    const harness = createHarness();
    const model = createIdpDirectoryWriteModel(harness);

    await expect(
      model.runIdpDirectoryEventRetryInPostgres(
        baseInput({ createPostgresClient: () => client, requestBody: { eventId: "idp_event_001" } })
      )
    ).rejects.toMatchObject({ status: 409, code: "idp_directory_event_completed" });
    expect(client.queries.map((query) => query.text)).toContain("ROLLBACK");
  });

  it("rejects with idp_directory_sync_job_not_found when the event's job is missing, and rolls back", async () => {
    const client = createFakeClient({ syncJobRow: null });
    const harness = createHarness();
    const model = createIdpDirectoryWriteModel(harness);

    await expect(
      model.runIdpDirectoryEventRetryInPostgres(
        baseInput({ createPostgresClient: () => client, requestBody: { eventId: "idp_event_001" } })
      )
    ).rejects.toMatchObject({ status: 404, code: "idp_directory_sync_job_not_found" });
    expect(client.queries.map((query) => query.text)).toContain("ROLLBACK");
  });

  it("rejects with idp_directory_sync_job_paused when the job is disabled, and rolls back", async () => {
    const client = createFakeClient({ syncJobRow: syncJobRow({ payload: syncJob({ enabled: false }) }) });
    const harness = createHarness();
    const model = createIdpDirectoryWriteModel(harness);

    await expect(
      model.runIdpDirectoryEventRetryInPostgres(
        baseInput({ createPostgresClient: () => client, requestBody: { eventId: "idp_event_001" } })
      )
    ).rejects.toMatchObject({ status: 409, code: "idp_directory_sync_job_paused" });
    expect(client.queries.map((query) => query.text)).toContain("ROLLBACK");
  });

  it("never leaks the connection string when authorization fails", async () => {
    const client = createFakeClient();
    const harness = createHarness({
      authorizeWorkerSessionForRoute: vi.fn(async () => {
        throw new TestAuthorizationError(401, "session_invalid");
      })
    });
    const model = createIdpDirectoryWriteModel(harness);

    await expect(
      model.runIdpDirectoryEventRetryInPostgres(
        baseInput({
          connectionString: "postgres://user:super-secret-password@host/db",
          createPostgresClient: () => client,
          requestBody: { eventId: "idp_event_001" }
        })
      )
    ).rejects.toSatisfy((error: unknown) => {
      const message = error instanceof Error ? error.message : String(error);
      return !message.includes("super-secret-password");
    });
  });

  it("rolls back when the 1st operational record upsert (event -> processing) throws", async () => {
    const client = createFakeClient();
    const upsertOperationalRecord = vi.fn(async () => {
      throw new Error("upsert_call_1_failed");
    });
    const harness = createHarness({ upsertOperationalRecord });
    const model = createIdpDirectoryWriteModel(harness);

    await expect(
      model.runIdpDirectoryEventRetryInPostgres(
        baseInput({ createPostgresClient: () => client, requestBody: { eventId: "idp_event_001" } })
      )
    ).rejects.toThrow("upsert_call_1_failed");
    expect(client.queries.map((query) => query.text)).toContain("ROLLBACK");
    expect(upsertOperationalRecord).toHaveBeenCalledTimes(1);
  });

  it.each([
    [2, "syncRun write, inside runWorkerIdpDirectorySyncInTransaction"],
    [3, "job update"],
    [4, "finalized event"]
  ] as const)("rolls back when the call #%i operational record upsert (%s) throws", async (callNumber, _label) => {
    const client = createFakeClient();
    const upsertOperationalRecord = vi.fn(async () => undefined);

    for (let call = 1; call < callNumber; call += 1) {
      upsertOperationalRecord.mockImplementationOnce(async () => undefined);
    }
    upsertOperationalRecord.mockImplementationOnce(async () => {
      throw new Error(`upsert_call_${callNumber}_failed`);
    });

    const harness = createHarness({ upsertOperationalRecord });
    const model = createIdpDirectoryWriteModel(harness);

    await expect(
      model.runIdpDirectoryEventRetryInPostgres(
        baseInput({ createPostgresClient: () => client, requestBody: { eventId: "idp_event_001" } })
      )
    ).rejects.toThrow(`upsert_call_${callNumber}_failed`);
    expect(client.queries.map((query) => query.text)).toContain("ROLLBACK");
    expect(upsertOperationalRecord).toHaveBeenCalledTimes(callNumber);
  });

  it("rolls back when tenantExternalKeyToUuid throws", async () => {
    const client = createFakeClient();
    const harness = createHarness({
      tenantExternalKeyToUuid: vi.fn(async () => {
        throw new Error("tenant_lookup_failed");
      })
    });
    const model = createIdpDirectoryWriteModel(harness);

    await expect(
      model.runIdpDirectoryEventRetryInPostgres(
        baseInput({ createPostgresClient: () => client, requestBody: { eventId: "idp_event_001" } })
      )
    ).rejects.toThrow("tenant_lookup_failed");
    expect(client.queries).toHaveLength(0);
  });

  it("propagates requiredSessionProof failures before opening a transaction", async () => {
    const client = createFakeClient();
    const harness = createHarness({
      requiredSessionProof: vi.fn(() => {
        throw new TestAuthorizationError(401, "session_proof_missing");
      })
    });
    const model = createIdpDirectoryWriteModel(harness);

    await expect(
      model.runIdpDirectoryEventRetryInPostgres(
        baseInput({ createPostgresClient: () => client, requestBody: { eventId: "idp_event_001" } })
      )
    ).rejects.toMatchObject({ status: 401, code: "session_proof_missing" });
    expect(client.queries).toHaveLength(0);
  });

  it("uses BEGIN ISOLATION LEVEL SERIALIZABLE for the transaction", async () => {
    const client = createFakeClient();
    const harness = createHarness();
    const model = createIdpDirectoryWriteModel(harness);

    await model.runIdpDirectoryEventRetryInPostgres(
      baseInput({ createPostgresClient: () => client, requestBody: { eventId: "idp_event_001" } })
    );

    expect(client.queries[0]?.text).toBe("BEGIN ISOLATION LEVEL SERIALIZABLE");
  });
});

describe("runIdpDirectorySyncInPostgres", () => {
  function syncInput(overrides: Record<string, unknown> = {}) {
    return {
      mode: "apply" as const,
      providerName: "Test IdP",
      users: [{ email: "ada@northview.edu", groups: [], status: "active" as const }],
      ...overrides
    };
  }

  it("runs RLS set_config as the first query", async () => {
    const client = createFakeClient();
    const harness = createHarness();
    const model = createIdpDirectoryWriteModel(harness);

    await model.runIdpDirectorySyncInPostgres(
      baseInput({ createPostgresClient: () => client, requestBody: syncInput() })
    );

    expect(client.queries[1]?.text).toBe("SELECT set_config('app.tenant_id', $1, true)");
    expect(client.queries[1]?.values).toEqual([tenantUuid]);
  });

  it("authorizes with security.manage before any mutating statement", async () => {
    const client = createFakeClient();
    const harness = createHarness();
    const model = createIdpDirectoryWriteModel(harness);

    await model.runIdpDirectorySyncInPostgres(
      baseInput({ createPostgresClient: () => client, requestBody: syncInput() })
    );

    expect(harness.authorizeWorkerSessionForRoute).toHaveBeenCalledWith(
      expect.objectContaining({ permission: "security.manage" })
    );
  });

  it("uses BEGIN ISOLATION LEVEL SERIALIZABLE for the transaction", async () => {
    const client = createFakeClient();
    const harness = createHarness();
    const model = createIdpDirectoryWriteModel(harness);

    await model.runIdpDirectorySyncInPostgres(
      baseInput({ createPostgresClient: () => client, requestBody: syncInput() })
    );

    expect(client.queries[0]?.text).toBe("BEGIN ISOLATION LEVEL SERIALIZABLE");
  });

  it("creates a new staff account for an active user with no existing staff row", async () => {
    const client = createFakeClient();
    const harness = createHarness();
    const model = createIdpDirectoryWriteModel(harness);

    const result = await model.runIdpDirectorySyncInPostgres(
      baseInput({ createPostgresClient: () => client, requestBody: syncInput() })
    );

    expect(result.status).toBe("completed");
    expect(result.summary.staffToCreate).toBe(1);
    expect(client.queries.map((query) => query.text)).toContain(idpDirectorySyncStaffUpsertSql);
    expect(harness.upsertOperationalRecord).toHaveBeenCalledTimes(1);
    expect(harness.appendAuditLogEntry).toHaveBeenCalledTimes(1);
    expect(harness.appendAuditLogEntry).toHaveBeenCalledWith(
      expect.objectContaining({ action: "idp.directory_sync.run" })
    );
    expect(client.queries.map((query) => query.text)).toContain("COMMIT");
  });

  it("rejects with tenant_identity_configuration_missing when no sso configuration row exists, and rolls back", async () => {
    const client = createFakeClient();
    const harness = createHarness();
    const brokenClient: PostgresClientLike & { queries: QueryCall[] } = {
      ...client,
      async query(text: string, values?: readonly unknown[]) {
        if (text === ssoConfigurationForUpdateSql) {
          client.queries.push({ text, values });
          return { rows: [] };
        }

        return client.query(text, values);
      }
    };
    const model = createIdpDirectoryWriteModel(harness);

    await expect(
      model.runIdpDirectorySyncInPostgres(
        baseInput({ createPostgresClient: () => brokenClient, requestBody: syncInput() })
      )
    ).rejects.toMatchObject({ status: 503, code: "tenant_identity_configuration_missing" });
    expect(client.queries.map((query) => query.text)).toContain("ROLLBACK");
  });

  it("rejects with plan_usage_authority_missing when creating staff and no plan usage row exists, and rolls back", async () => {
    const client = createFakeClient();
    const brokenClient: PostgresClientLike & { queries: QueryCall[] } = {
      ...client,
      async query(text: string, values?: readonly unknown[]) {
        if (text === usageReportPlanUsageSql) {
          client.queries.push({ text, values });
          return { rows: [] };
        }

        return client.query(text, values);
      }
    };
    const harness = createHarness();
    const model = createIdpDirectoryWriteModel(harness);

    await expect(
      model.runIdpDirectorySyncInPostgres(
        baseInput({ createPostgresClient: () => brokenClient, requestBody: syncInput() })
      )
    ).rejects.toMatchObject({ status: 503, code: "plan_usage_authority_missing" });
    expect(client.queries.map((query) => query.text)).toContain("ROLLBACK");
  });

  it("does not query plan usage when there is no new staff to create", async () => {
    const client = createFakeClient({
      staffRows: [
        {
          created_at: now.toISOString(),
          email: "ada@northview.edu",
          external_key: "staff_001",
          metadata: {},
          name: "Ada",
          organization_unit_external_key: null,
          organization_unit_uuid: null,
          roles: ["teacher"],
          status: "active",
          user_uuid: "33333333-3333-3333-3333-333333333333"
        }
      ]
    });
    const harness = createHarness();
    const model = createIdpDirectoryWriteModel(harness);

    await model.runIdpDirectorySyncInPostgres(
      baseInput({ createPostgresClient: () => client, requestBody: syncInput() })
    );

    expect(client.queries.map((query) => query.text)).not.toContain(usageReportPlanUsageSql);
  });

  it("never leaks the connection string when authorization fails", async () => {
    const client = createFakeClient();
    const harness = createHarness({
      authorizeWorkerSessionForRoute: vi.fn(async () => {
        throw new TestAuthorizationError(401, "session_invalid");
      })
    });
    const model = createIdpDirectoryWriteModel(harness);

    await expect(
      model.runIdpDirectorySyncInPostgres(
        baseInput({
          connectionString: "postgres://user:super-secret-password@host/db",
          createPostgresClient: () => client,
          requestBody: syncInput()
        })
      )
    ).rejects.toSatisfy((error: unknown) => {
      const message = error instanceof Error ? error.message : String(error);
      return !message.includes("super-secret-password");
    });
  });

  it("rolls back when authorization fails", async () => {
    const client = createFakeClient();
    const harness = createHarness({
      authorizeWorkerSessionForRoute: vi.fn(async () => {
        throw new TestAuthorizationError(401, "session_invalid");
      })
    });
    const model = createIdpDirectoryWriteModel(harness);

    await expect(
      model.runIdpDirectorySyncInPostgres(
        baseInput({ createPostgresClient: () => client, requestBody: syncInput() })
      )
    ).rejects.toThrow();
    expect(client.queries.map((query) => query.text)).toContain("ROLLBACK");
  });

  it.each([
    ["sso config", "ssoConfigQuery"],
    ["staff", "staffQuery"],
    ["active sessions", "activeSessionsQuery"]
  ] as const)("rolls back when the %s query fails", async (_label, throwOnKey) => {
    const client = createFakeClient({
      staffRows: [
        {
          created_at: now.toISOString(),
          email: "old@northview.edu",
          external_key: "staff_old",
          metadata: {},
          name: "Old Staff",
          organization_unit_external_key: null,
          organization_unit_uuid: null,
          roles: ["teacher"],
          status: "active",
          user_uuid: "44444444-4444-4444-4444-444444444444"
        }
      ],
      throwOn: { [throwOnKey]: true }
    });
    const harness = createHarness();
    const model = createIdpDirectoryWriteModel(harness);

    await expect(
      model.runIdpDirectorySyncInPostgres(
        baseInput({
          createPostgresClient: () => client,
          requestBody: syncInput({ deprovisionMissingUsers: true, users: [] })
        })
      )
    ).rejects.toThrow();
    expect(client.queries.map((query) => query.text)).toContain("ROLLBACK");
  });

  it("rolls back when the operational record upsert throws", async () => {
    const client = createFakeClient();
    const harness = createHarness({
      upsertOperationalRecord: vi.fn(async () => {
        throw new Error("upsert_operational_record_failed");
      })
    });
    const model = createIdpDirectoryWriteModel(harness);

    await expect(
      model.runIdpDirectorySyncInPostgres(
        baseInput({ createPostgresClient: () => client, requestBody: syncInput() })
      )
    ).rejects.toThrow("upsert_operational_record_failed");
    expect(client.queries.map((query) => query.text)).toContain("ROLLBACK");
  });

  it("rolls back when the staff upsert throws", async () => {
    const client = createFakeClient();
    const brokenClient: PostgresClientLike & { queries: QueryCall[] } = {
      ...client,
      async query(text: string, values?: readonly unknown[]) {
        if (text === idpDirectorySyncStaffUpsertSql) {
          client.queries.push({ text, values });
          throw new Error("staff_upsert_failed");
        }

        return client.query(text, values);
      }
    };
    const harness = createHarness();
    const model = createIdpDirectoryWriteModel(harness);

    await expect(
      model.runIdpDirectorySyncInPostgres(
        baseInput({ createPostgresClient: () => brokenClient, requestBody: syncInput() })
      )
    ).rejects.toThrow("staff_upsert_failed");
    expect(client.queries.map((query) => query.text)).toContain("ROLLBACK");
  });

  it("rolls back when appendAuditLogEntry throws", async () => {
    const client = createFakeClient();
    const harness = createHarness({
      appendAuditLogEntry: vi.fn(async () => {
        throw new Error("append_audit_log_failed");
      })
    });
    const model = createIdpDirectoryWriteModel(harness);

    await expect(
      model.runIdpDirectorySyncInPostgres(
        baseInput({ createPostgresClient: () => client, requestBody: syncInput() })
      )
    ).rejects.toThrow("append_audit_log_failed");
    expect(client.queries.map((query) => query.text)).toContain("ROLLBACK");
  });

  it("rolls back when tenantExternalKeyToUuid throws", async () => {
    const client = createFakeClient();
    const harness = createHarness({
      tenantExternalKeyToUuid: vi.fn(async () => {
        throw new Error("tenant_lookup_failed");
      })
    });
    const model = createIdpDirectoryWriteModel(harness);

    await expect(
      model.runIdpDirectorySyncInPostgres(
        baseInput({ createPostgresClient: () => client, requestBody: syncInput() })
      )
    ).rejects.toThrow("tenant_lookup_failed");
    expect(client.queries).toHaveLength(0);
  });

  it("propagates requiredSessionProof failures before opening a transaction", async () => {
    const client = createFakeClient();
    const harness = createHarness({
      requiredSessionProof: vi.fn(() => {
        throw new TestAuthorizationError(401, "session_proof_missing");
      })
    });
    const model = createIdpDirectoryWriteModel(harness);

    await expect(
      model.runIdpDirectorySyncInPostgres(
        baseInput({ createPostgresClient: () => client, requestBody: syncInput() })
      )
    ).rejects.toMatchObject({ status: 401, code: "session_proof_missing" });
    expect(client.queries).toHaveLength(0);
  });
});

describe("runIdpDirectorySyncJobInPostgres", () => {
  it("runs RLS set_config as the first query", async () => {
    const client = createFakeClient();
    const harness = createHarness();
    const model = createIdpDirectoryWriteModel(harness);

    await model.runIdpDirectorySyncJobInPostgres(
      baseInput({ createPostgresClient: () => client, requestBody: { jobId: "idp_sync_job_001" } })
    );

    expect(client.queries[1]?.text).toBe("SELECT set_config('app.tenant_id', $1, true)");
    expect(client.queries[1]?.values).toEqual([tenantUuid]);
  });

  it("authorizes with security.manage before any mutating statement", async () => {
    const client = createFakeClient();
    const harness = createHarness();
    const model = createIdpDirectoryWriteModel(harness);

    await model.runIdpDirectorySyncJobInPostgres(
      baseInput({ createPostgresClient: () => client, requestBody: { jobId: "idp_sync_job_001" } })
    );

    expect(harness.authorizeWorkerSessionForRoute).toHaveBeenCalledWith(
      expect.objectContaining({ permission: "security.manage" })
    );
  });

  it("queues an event, runs the sync, and returns the finalized event/job/syncRun", async () => {
    const client = createFakeClient();
    const harness = createHarness();
    const model = createIdpDirectoryWriteModel(harness);

    const result = await model.runIdpDirectorySyncJobInPostgres(
      baseInput({ createPostgresClient: () => client, requestBody: { jobId: "idp_sync_job_001" } })
    );

    expect(result.job.id).toBe("idp_sync_job_001");
    expect(result.event.status).toBe("completed");
    expect(harness.appendAuditLogEntry).toHaveBeenCalledWith(
      expect.objectContaining({ action: "idp.directory_event.queued" })
    );
    expect(client.queries.map((query) => query.text)).toContain("COMMIT");
  });

  it("rejects with idp_directory_sync_job_not_found when no row is returned, and rolls back", async () => {
    const client = createFakeClient({ syncJobRow: null });
    const harness = createHarness();
    const model = createIdpDirectoryWriteModel(harness);

    await expect(
      model.runIdpDirectorySyncJobInPostgres(
        baseInput({ createPostgresClient: () => client, requestBody: { jobId: "missing" } })
      )
    ).rejects.toMatchObject({ status: 404, code: "idp_directory_sync_job_not_found" });
    expect(client.queries.map((query) => query.text)).toContain("ROLLBACK");
  });

  it("rejects with idp_directory_sync_job_paused when the job is disabled, and rolls back", async () => {
    const client = createFakeClient({ syncJobRow: syncJobRow({ payload: syncJob({ enabled: false }) }) });
    const harness = createHarness();
    const model = createIdpDirectoryWriteModel(harness);

    await expect(
      model.runIdpDirectorySyncJobInPostgres(
        baseInput({ createPostgresClient: () => client, requestBody: { jobId: "idp_sync_job_001" } })
      )
    ).rejects.toMatchObject({ status: 409, code: "idp_directory_sync_job_paused" });
    expect(client.queries.map((query) => query.text)).toContain("ROLLBACK");
  });

  it("rejects an empty sampleUsers array during row-mapping (snapshotLikeIdpDirectoryUsers validates length >= 1 before the job_no_users business check can run), and rolls back", async () => {
    const client = createFakeClient({ syncJobRow: syncJobRow({ payload: syncJob({ sampleUsers: [] }) }) });
    const harness = createHarness();
    const model = createIdpDirectoryWriteModel(harness);

    await expect(
      model.runIdpDirectorySyncJobInPostgres(
        baseInput({ createPostgresClient: () => client, requestBody: { jobId: "idp_sync_job_001" } })
      )
    ).rejects.toMatchObject({ status: 409, code: "idp_directory_sync_job_users_invalid" });
    expect(client.queries.map((query) => query.text)).toContain("ROLLBACK");
  });

  it("never leaks the connection string when authorization fails", async () => {
    const client = createFakeClient();
    const harness = createHarness({
      authorizeWorkerSessionForRoute: vi.fn(async () => {
        throw new TestAuthorizationError(401, "session_invalid");
      })
    });
    const model = createIdpDirectoryWriteModel(harness);

    await expect(
      model.runIdpDirectorySyncJobInPostgres(
        baseInput({
          connectionString: "postgres://user:super-secret-password@host/db",
          createPostgresClient: () => client,
          requestBody: { jobId: "idp_sync_job_001" }
        })
      )
    ).rejects.toSatisfy((error: unknown) => {
      const message = error instanceof Error ? error.message : String(error);
      return !message.includes("super-secret-password");
    });
  });

  it("rolls back when authorization fails", async () => {
    const client = createFakeClient();
    const harness = createHarness({
      authorizeWorkerSessionForRoute: vi.fn(async () => {
        throw new TestAuthorizationError(401, "session_invalid");
      })
    });
    const model = createIdpDirectoryWriteModel(harness);

    await expect(
      model.runIdpDirectorySyncJobInPostgres(
        baseInput({ createPostgresClient: () => client, requestBody: { jobId: "idp_sync_job_001" } })
      )
    ).rejects.toThrow();
    expect(client.queries.map((query) => query.text)).toContain("ROLLBACK");
  });

  it.each([
    [1, "event queued"],
    [2, "event processing"],
    [3, "syncRun write"],
    [4, "job update"],
    [5, "finalized event"]
  ] as const)("rolls back when the call #%i operational record upsert (%s) throws", async (callNumber, _label) => {
    const client = createFakeClient();
    const upsertOperationalRecord = vi.fn(async () => undefined);

    for (let call = 1; call < callNumber; call += 1) {
      upsertOperationalRecord.mockImplementationOnce(async () => undefined);
    }
    upsertOperationalRecord.mockImplementationOnce(async () => {
      throw new Error(`upsert_call_${callNumber}_failed`);
    });

    const harness = createHarness({ upsertOperationalRecord });
    const model = createIdpDirectoryWriteModel(harness);

    await expect(
      model.runIdpDirectorySyncJobInPostgres(
        baseInput({ createPostgresClient: () => client, requestBody: { jobId: "idp_sync_job_001" } })
      )
    ).rejects.toThrow(`upsert_call_${callNumber}_failed`);
    expect(client.queries.map((query) => query.text)).toContain("ROLLBACK");
    expect(upsertOperationalRecord).toHaveBeenCalledTimes(callNumber);
  });

  it.each([
    [1, "event queued audit"],
    [2, "sync run audit"]
  ] as const)("rolls back when the call #%i appendAuditLogEntry (%s) throws", async (callNumber, _label) => {
    const client = createFakeClient();
    const appendAuditLogEntry = vi.fn(async () => undefined);

    for (let call = 1; call < callNumber; call += 1) {
      appendAuditLogEntry.mockImplementationOnce(async () => undefined);
    }
    appendAuditLogEntry.mockImplementationOnce(async () => {
      throw new Error(`append_audit_call_${callNumber}_failed`);
    });

    const harness = createHarness({ appendAuditLogEntry });
    const model = createIdpDirectoryWriteModel(harness);

    await expect(
      model.runIdpDirectorySyncJobInPostgres(
        baseInput({ createPostgresClient: () => client, requestBody: { jobId: "idp_sync_job_001" } })
      )
    ).rejects.toThrow(`append_audit_call_${callNumber}_failed`);
    expect(client.queries.map((query) => query.text)).toContain("ROLLBACK");
    expect(appendAuditLogEntry).toHaveBeenCalledTimes(callNumber);
  });

  it("rolls back when tenantExternalKeyToUuid throws", async () => {
    const client = createFakeClient();
    const harness = createHarness({
      tenantExternalKeyToUuid: vi.fn(async () => {
        throw new Error("tenant_lookup_failed");
      })
    });
    const model = createIdpDirectoryWriteModel(harness);

    await expect(
      model.runIdpDirectorySyncJobInPostgres(
        baseInput({ createPostgresClient: () => client, requestBody: { jobId: "idp_sync_job_001" } })
      )
    ).rejects.toThrow("tenant_lookup_failed");
    expect(client.queries).toHaveLength(0);
  });

  it("propagates requiredSessionProof failures before opening a transaction", async () => {
    const client = createFakeClient();
    const harness = createHarness({
      requiredSessionProof: vi.fn(() => {
        throw new TestAuthorizationError(401, "session_proof_missing");
      })
    });
    const model = createIdpDirectoryWriteModel(harness);

    await expect(
      model.runIdpDirectorySyncJobInPostgres(
        baseInput({ createPostgresClient: () => client, requestBody: { jobId: "idp_sync_job_001" } })
      )
    ).rejects.toMatchObject({ status: 401, code: "session_proof_missing" });
    expect(client.queries).toHaveLength(0);
  });

  it("uses BEGIN ISOLATION LEVEL SERIALIZABLE for the transaction", async () => {
    const client = createFakeClient();
    const harness = createHarness();
    const model = createIdpDirectoryWriteModel(harness);

    await model.runIdpDirectorySyncJobInPostgres(
      baseInput({ createPostgresClient: () => client, requestBody: { jobId: "idp_sync_job_001" } })
    );

    expect(client.queries[0]?.text).toBe("BEGIN ISOLATION LEVEL SERIALIZABLE");
  });
});

describe("runIdpDirectoryWebhookInPostgres", () => {
  function webhookInput(overrides: Partial<WorkerRunIdpDirectoryWebhookInput> = {}): WorkerRunIdpDirectoryWebhookInput {
    return {
      jobId: "idp_sync_job_001",
      signature: "sha256=test-signature",
      timestamp: now.toISOString(),
      users: [{ email: "ada@northview.edu", groups: [], status: "active" }],
      ...overrides
    };
  }

  it("rejects when no webhook secret encryption key is configured, before opening a transaction", async () => {
    const client = createFakeClient();
    const harness = createHarness();
    const model = createIdpDirectoryWriteModel(harness);

    await expect(
      model.runIdpDirectoryWebhookInPostgres(
        baseInput({ createPostgresClient: () => client, requestBody: webhookInput() })
      )
    ).rejects.toThrow();
    expect(client.queries).toHaveLength(0);
  });

  it("runs RLS set_config as the first query", async () => {
    const client = createFakeClient({ webhookSecretRow: null });
    const harness = createHarness();
    const model = createIdpDirectoryWriteModel(harness);

    await expect(
      model.runIdpDirectoryWebhookInPostgres(
        baseInput({ createPostgresClient: () => client, requestBody: webhookInput(), webhookSecretEncryptionKey })
      )
    ).rejects.toThrow();

    expect(client.queries[1]?.text).toBe("SELECT set_config('app.tenant_id', $1, true)");
    expect(client.queries[1]?.values).toEqual([tenantUuid]);
  });

  it("does not call authorizeWorkerSessionForRoute -- webhook auth is signature-based, not session-based", async () => {
    const client = createFakeClient({ webhookSecretRow: null });
    const harness = createHarness();
    const model = createIdpDirectoryWriteModel(harness);

    await expect(
      model.runIdpDirectoryWebhookInPostgres(
        baseInput({ createPostgresClient: () => client, requestBody: webhookInput(), webhookSecretEncryptionKey })
      )
    ).rejects.toThrow();

    expect(harness.authorizeWorkerSessionForRoute).not.toHaveBeenCalled();
  });

  it("rejects with idp_directory_sync_job_not_found when no job row is returned, and rolls back", async () => {
    const client = createFakeClient({ syncJobRow: null });
    const harness = createHarness();
    const model = createIdpDirectoryWriteModel(harness);

    await expect(
      model.runIdpDirectoryWebhookInPostgres(
        baseInput({ createPostgresClient: () => client, requestBody: webhookInput(), webhookSecretEncryptionKey })
      )
    ).rejects.toMatchObject({ status: 404, code: "idp_directory_sync_job_not_found" });
    expect(client.queries.map((query) => query.text)).toContain("ROLLBACK");
  });

  it("rejects with idp_directory_sync_job_paused when the job is disabled, and rolls back", async () => {
    const client = createFakeClient({ syncJobRow: syncJobRow({ payload: syncJob({ enabled: false }) }) });
    const harness = createHarness();
    const model = createIdpDirectoryWriteModel(harness);

    await expect(
      model.runIdpDirectoryWebhookInPostgres(
        baseInput({ createPostgresClient: () => client, requestBody: webhookInput(), webhookSecretEncryptionKey })
      )
    ).rejects.toMatchObject({ status: 409, code: "idp_directory_sync_job_paused" });
    expect(client.queries.map((query) => query.text)).toContain("ROLLBACK");
  });

  it("rejects with idp_directory_webhook_not_configured when the job has no webhook secret configured, and rolls back", async () => {
    const client = createFakeClient({
      syncJobRow: syncJobRow({ payload: syncJob({ webhookEnabled: true, webhookSecretConfigured: false }) })
    });
    const harness = createHarness();
    const model = createIdpDirectoryWriteModel(harness);

    await expect(
      model.runIdpDirectoryWebhookInPostgres(
        baseInput({ createPostgresClient: () => client, requestBody: webhookInput(), webhookSecretEncryptionKey })
      )
    ).rejects.toMatchObject({ status: 409, code: "idp_directory_webhook_not_configured" });
    expect(client.queries.map((query) => query.text)).toContain("ROLLBACK");
  });

  it("rejects with idp_directory_webhook_not_configured when webhookEnabled is false, and rolls back", async () => {
    const client = createFakeClient({
      syncJobRow: syncJobRow({ payload: syncJob({ webhookEnabled: false, webhookSecretConfigured: true }) })
    });
    const harness = createHarness();
    const model = createIdpDirectoryWriteModel(harness);

    await expect(
      model.runIdpDirectoryWebhookInPostgres(
        baseInput({ createPostgresClient: () => client, requestBody: webhookInput(), webhookSecretEncryptionKey })
      )
    ).rejects.toMatchObject({ status: 409, code: "idp_directory_webhook_not_configured" });
    expect(client.queries.map((query) => query.text)).toContain("ROLLBACK");
  });

  it("rejects with idp_directory_webhook_signature_invalid when the secret does not match the signature, and rolls back", async () => {
    const fixture = await validWebhookFixture();
    const client = createFakeClient({
      syncJobRow: syncJobRow({ payload: syncJob({ webhookEnabled: true, webhookSecretConfigured: true }) }),
      webhookSecretRow: { encrypted_secret: fixture.encryptedSecret, encryption_version: 1, secret_sha256: fixture.secretSha256 }
    });
    const harness = createHarness();
    const model = createIdpDirectoryWriteModel(harness);

    await expect(
      model.runIdpDirectoryWebhookInPostgres(
        baseInput({
          createPostgresClient: () => client,
          requestBody: { ...fixture.requestBody, signature: "sha256=definitely-not-the-right-signature" },
          webhookSecretEncryptionKey
        })
      )
    ).rejects.toMatchObject({ status: 401, code: "idp_directory_webhook_signature_invalid" });
    expect(client.queries.map((query) => query.text)).toContain("ROLLBACK");
  });

  it("rejects with idp_directory_webhook_timestamp_outside_replay_window for a stale timestamp, and rolls back", async () => {
    const fixture = await validWebhookFixture({ timestamp: new Date(Date.now() - 3600_000).toISOString() });
    const client = createFakeClient({
      syncJobRow: syncJobRow({ payload: syncJob({ webhookEnabled: true, webhookSecretConfigured: true }) }),
      webhookSecretRow: { encrypted_secret: fixture.encryptedSecret, encryption_version: 1, secret_sha256: fixture.secretSha256 }
    });
    const harness = createHarness();
    const model = createIdpDirectoryWriteModel(harness);

    await expect(
      model.runIdpDirectoryWebhookInPostgres(
        baseInput({
          createPostgresClient: () => client,
          requestBody: fixture.requestBody,
          webhookSecretEncryptionKey
        })
      )
    ).rejects.toMatchObject({ status: 401, code: "idp_directory_webhook_timestamp_outside_replay_window" });
    expect(client.queries.map((query) => query.text)).toContain("ROLLBACK");
  });

  it("rate-limits a verified IdP webhook before replay registration", async () => {
    const events: string[] = [];
    const fixture = await validWebhookFixture();
    const client = createFakeClient({
      onQuery(call) {
        if (call.text === idpDirectoryWebhookEventByReplayKeyForUpdateSql) {
          events.push("replay-query");
        }
      },
      syncJobRow: syncJobRow({ payload: syncJob({ webhookEnabled: true, webhookSecretConfigured: true }) }),
      webhookSecretRow: { encrypted_secret: fixture.encryptedSecret, encryption_version: 1, secret_sha256: fixture.secretSha256 }
    });
    const enforceRateLimit = vi.fn(async () => {
      events.push("rate-limit");
    });
    const harness = createHarness({
      enforceRateLimit
    } as unknown as Partial<IdpDirectoryWriteModelDependencies<TestConfig>>);
    const model = createIdpDirectoryWriteModel(harness);
    const input = baseInput({
      createPostgresClient: () => client,
      requestBody: fixture.requestBody,
      webhookSecretEncryptionKey
    });

    await model.runIdpDirectoryWebhookInPostgres(input);

    expect(enforceRateLimit).toHaveBeenCalledWith({
      client,
      config: input.rateLimitConfig,
      now: input.now,
      operation: "idp-directory-webhook",
      request: input.request,
      tenantExternalKey
    });
    expect(events).toEqual(["rate-limit", "replay-query"]);
  });

  it("rolls back a verified IdP webhook before replay or business writes when rate limiting denies", async () => {
    const fixture = await validWebhookFixture();
    const client = createFakeClient({
      syncJobRow: syncJobRow({ payload: syncJob({ webhookEnabled: true, webhookSecretConfigured: true }) }),
      webhookSecretRow: { encrypted_secret: fixture.encryptedSecret, encryption_version: 1, secret_sha256: fixture.secretSha256 }
    });
    const rateLimitError = new TestAuthorizationError(429, "worker_rate_limit_exceeded");
    const harness = createHarness({
      enforceRateLimit: vi.fn(async () => {
        throw rateLimitError;
      })
    } as unknown as Partial<IdpDirectoryWriteModelDependencies<TestConfig>>);
    const model = createIdpDirectoryWriteModel(harness);

    await expect(
      model.runIdpDirectoryWebhookInPostgres(
        baseInput({
          createPostgresClient: () => client,
          requestBody: fixture.requestBody,
          webhookSecretEncryptionKey
        })
      )
    ).rejects.toBe(rateLimitError);
    expect(client.queries.map((query) => query.text)).not.toContain(
      idpDirectoryWebhookEventByReplayKeyForUpdateSql
    );
    expect(client.queries.map((query) => query.text).at(-1)).toBe("ROLLBACK");
    expect(harness.upsertOperationalRecord).not.toHaveBeenCalled();
    expect(harness.appendAuditLogEntry).not.toHaveBeenCalled();
  });

  it("accepts a correctly-signed webhook, queues and finalizes an event, and returns replayed: false", async () => {
    const fixture = await validWebhookFixture();
    const client = createFakeClient({
      syncJobRow: syncJobRow({ payload: syncJob({ webhookEnabled: true, webhookSecretConfigured: true }) }),
      webhookSecretRow: { encrypted_secret: fixture.encryptedSecret, encryption_version: 1, secret_sha256: fixture.secretSha256 }
    });
    const harness = createHarness();
    const model = createIdpDirectoryWriteModel(harness);

    const result = await model.runIdpDirectoryWebhookInPostgres(
      baseInput({
        createPostgresClient: () => client,
        requestBody: fixture.requestBody,
        webhookSecretEncryptionKey
      })
    );

    expect(result.replayed).toBe(false);
    expect(result.event.trigger).toBe("webhook");
    expect(result.job.id).toBe("idp_sync_job_001");
    expect(harness.appendAuditLogEntry).toHaveBeenCalledWith(
      expect.objectContaining({ action: "idp.directory_event.queued" })
    );
    expect(client.queries.map((query) => query.text)).toContain("COMMIT");
  });

  it("short-circuits a replayed webhook without duplicate business mutation: replayed: true, audit-only idp.directory_event.replay_ignored, and no raw mutating statement", async () => {
    const fixture = await validWebhookFixture();
    const priorEvent = directoryEvent({
      completedAt: new Date().toISOString(),
      status: "completed",
      syncRunId: "idp_sync_run_001",
      trigger: "webhook",
      webhookReplayKey: "existing-replay-key"
    });
    const client = createFakeClient({
      replayEventRow: eventRow({ payload: priorEvent, status: "completed" }),
      syncJobRow: syncJobRow({ payload: syncJob({ webhookEnabled: true, webhookSecretConfigured: true }) }),
      webhookSecretRow: { encrypted_secret: fixture.encryptedSecret, encryption_version: 1, secret_sha256: fixture.secretSha256 }
    });
    const harness = createHarness();
    const model = createIdpDirectoryWriteModel(harness);

    const result = await model.runIdpDirectoryWebhookInPostgres(
      baseInput({
        createPostgresClient: () => client,
        requestBody: fixture.requestBody,
        webhookSecretEncryptionKey
      })
    );

    expect(result.replayed).toBe(true);
    expect(result.event.id).toBe("idp_event_001");
    expect(harness.appendAuditLogEntry).toHaveBeenCalledTimes(1);
    expect(harness.appendAuditLogEntry).toHaveBeenCalledWith(
      expect.objectContaining({ action: "idp.directory_event.replay_ignored" })
    );
    expect(harness.upsertOperationalRecord).not.toHaveBeenCalled();
    const mutatingStatements = client.queries
      .map((query) => query.text)
      .filter((text) => /^INSERT|^UPDATE/.test(text.trim()));
    expect(mutatingStatements).toHaveLength(0);
    expect(client.queries.map((query) => query.text)).toContain("COMMIT");
  });

  it("rejects with idp_directory_webhook_replay_already_processing when the replayed event has no syncRunId yet, and rolls back", async () => {
    const fixture = await validWebhookFixture();
    const priorEvent = directoryEvent({
      status: "processing",
      syncRunId: undefined,
      trigger: "webhook",
      webhookReplayKey: "existing-replay-key"
    });
    const client = createFakeClient({
      replayEventRow: eventRow({ payload: priorEvent, status: "processing" }),
      syncJobRow: syncJobRow({ payload: syncJob({ webhookEnabled: true, webhookSecretConfigured: true }) }),
      webhookSecretRow: { encrypted_secret: fixture.encryptedSecret, encryption_version: 1, secret_sha256: fixture.secretSha256 }
    });
    const harness = createHarness();
    const model = createIdpDirectoryWriteModel(harness);

    await expect(
      model.runIdpDirectoryWebhookInPostgres(
        baseInput({
          createPostgresClient: () => client,
          requestBody: fixture.requestBody,
          webhookSecretEncryptionKey
        })
      )
    ).rejects.toMatchObject({ status: 409, code: "idp_directory_webhook_replay_already_processing" });
    expect(client.queries.map((query) => query.text)).toContain("ROLLBACK");
  });

  it("rolls back a correctly-signed webhook when the operational record upsert throws", async () => {
    const fixture = await validWebhookFixture();
    const client = createFakeClient({
      syncJobRow: syncJobRow({ payload: syncJob({ webhookEnabled: true, webhookSecretConfigured: true }) }),
      webhookSecretRow: { encrypted_secret: fixture.encryptedSecret, encryption_version: 1, secret_sha256: fixture.secretSha256 }
    });
    const harness = createHarness({
      upsertOperationalRecord: vi.fn(async () => {
        throw new Error("upsert_operational_record_failed");
      })
    });
    const model = createIdpDirectoryWriteModel(harness);

    await expect(
      model.runIdpDirectoryWebhookInPostgres(
        baseInput({
          createPostgresClient: () => client,
          requestBody: fixture.requestBody,
          webhookSecretEncryptionKey
        })
      )
    ).rejects.toThrow("upsert_operational_record_failed");
    expect(client.queries.map((query) => query.text)).toContain("ROLLBACK");
  });

  it("never leaks the connection string when the job lookup fails", async () => {
    const client = createFakeClient({ syncJobRow: null });
    const harness = createHarness();
    const model = createIdpDirectoryWriteModel(harness);

    await expect(
      model.runIdpDirectoryWebhookInPostgres(
        baseInput({
          connectionString: "postgres://user:super-secret-password@host/db",
          createPostgresClient: () => client,
          requestBody: webhookInput(),
          webhookSecretEncryptionKey
        })
      )
    ).rejects.toSatisfy((error: unknown) => {
      const message = error instanceof Error ? error.message : String(error);
      return !message.includes("super-secret-password");
    });
  });

  it("rolls back when tenantExternalKeyToUuid throws", async () => {
    const client = createFakeClient();
    const harness = createHarness({
      tenantExternalKeyToUuid: vi.fn(async () => {
        throw new Error("tenant_lookup_failed");
      })
    });
    const model = createIdpDirectoryWriteModel(harness);

    await expect(
      model.runIdpDirectoryWebhookInPostgres(
        baseInput({ createPostgresClient: () => client, requestBody: webhookInput(), webhookSecretEncryptionKey })
      )
    ).rejects.toThrow("tenant_lookup_failed");
    expect(client.queries).toHaveLength(0);
  });

  it("uses BEGIN ISOLATION LEVEL SERIALIZABLE for the transaction", async () => {
    const client = createFakeClient({ syncJobRow: null });
    const harness = createHarness();
    const model = createIdpDirectoryWriteModel(harness);

    await expect(
      model.runIdpDirectoryWebhookInPostgres(
        baseInput({ createPostgresClient: () => client, requestBody: webhookInput(), webhookSecretEncryptionKey })
      )
    ).rejects.toThrow();
    expect(client.queries[0]?.text).toBe("BEGIN ISOLATION LEVEL SERIALIZABLE");
  });
});

describe("hardenIdpDirectoryReadinessInPostgres", () => {
  function hardeningInput(overrides: Record<string, unknown> = {}) {
    return { ...overrides };
  }

  it("runs RLS set_config as the first query", async () => {
    const client = createFakeClient();
    const harness = createHarness();
    const model = createIdpDirectoryWriteModel(harness);

    await model.hardenIdpDirectoryReadinessInPostgres(
      baseInput({ createPostgresClient: () => client, requestBody: hardeningInput() })
    );

    expect(client.queries[1]?.text).toBe("SELECT set_config('app.tenant_id', $1, true)");
    expect(client.queries[1]?.values).toEqual([tenantUuid]);
  });

  it("authorizes with security.manage before any mutating statement", async () => {
    const client = createFakeClient();
    const harness = createHarness();
    const model = createIdpDirectoryWriteModel(harness);

    await model.hardenIdpDirectoryReadinessInPostgres(
      baseInput({ createPostgresClient: () => client, requestBody: hardeningInput() })
    );

    expect(harness.authorizeWorkerSessionForRoute).toHaveBeenCalledWith(
      expect.objectContaining({ permission: "security.manage" })
    );
  });

  it("uses BEGIN ISOLATION LEVEL SERIALIZABLE for the transaction", async () => {
    const client = createFakeClient();
    const harness = createHarness();
    const model = createIdpDirectoryWriteModel(harness);

    await model.hardenIdpDirectoryReadinessInPostgres(
      baseInput({ createPostgresClient: () => client, requestBody: hardeningInput() })
    );

    expect(client.queries[0]?.text).toBe("BEGIN ISOLATION LEVEL SERIALIZABLE");
  });

  it("runs a dry-run first, then applies if the dry-run completed without errors", async () => {
    const client = createFakeClient({
      staffRows: [
        {
          email: "old.teacher@northview.edu",
          external_key: "staff_old",
          name: "Old Teacher",
          organization_unit_external_key: null,
          status: "active",
          user_uuid: "55555555-5555-5555-5555-555555555555"
        }
      ]
    });
    const harness = createHarness();
    const model = createIdpDirectoryWriteModel(harness);

    const result = await model.hardenIdpDirectoryReadinessInPostgres(
      baseInput({ createPostgresClient: () => client, requestBody: hardeningInput() })
    );

    expect(result.dryRun.mode).toBe("dry_run");
    expect(result.applyRun?.mode).toBe("apply");
    expect(result.idpDirectoryReadiness.status).toBe("ready");
    expect(client.queries.map((query) => query.text)).toContain("COMMIT");
  });

  it("includes evidence-packet procurement readiness from readPolicyReadinessEvidencePacketsInTransaction", async () => {
    const client = createFakeClient();
    const harness = createHarness({
      readPolicyReadinessEvidencePacketsInTransaction: vi.fn(async () => ({
        procurementReadiness: { vendorAssessmentsComplete: true }
      }))
    });
    const model = createIdpDirectoryWriteModel(harness);

    const result = await model.hardenIdpDirectoryReadinessInPostgres(
      baseInput({ createPostgresClient: () => client, requestBody: hardeningInput() })
    );

    expect(result.procurementReadiness).toEqual({ vendorAssessmentsComplete: true });
  });

  it("never leaks the connection string when authorization fails", async () => {
    const client = createFakeClient();
    const harness = createHarness({
      authorizeWorkerSessionForRoute: vi.fn(async () => {
        throw new TestAuthorizationError(401, "session_invalid");
      })
    });
    const model = createIdpDirectoryWriteModel(harness);

    await expect(
      model.hardenIdpDirectoryReadinessInPostgres(
        baseInput({
          connectionString: "postgres://user:super-secret-password@host/db",
          createPostgresClient: () => client,
          requestBody: hardeningInput()
        })
      )
    ).rejects.toSatisfy((error: unknown) => {
      const message = error instanceof Error ? error.message : String(error);
      return !message.includes("super-secret-password");
    });
  });

  it("rolls back when authorization fails", async () => {
    const client = createFakeClient();
    const harness = createHarness({
      authorizeWorkerSessionForRoute: vi.fn(async () => {
        throw new TestAuthorizationError(401, "session_invalid");
      })
    });
    const model = createIdpDirectoryWriteModel(harness);

    await expect(
      model.hardenIdpDirectoryReadinessInPostgres(
        baseInput({ createPostgresClient: () => client, requestBody: hardeningInput() })
      )
    ).rejects.toThrow();
    expect(client.queries.map((query) => query.text)).toContain("ROLLBACK");
  });

  it("rejects with tenant_identity_configuration_missing when no sso configuration row exists, and rolls back", async () => {
    const client = createFakeClient();
    const brokenClient: PostgresClientLike & { queries: QueryCall[] } = {
      ...client,
      async query(text: string, values?: readonly unknown[]) {
        if (text === ssoConfigurationForUpdateSql) {
          client.queries.push({ text, values });
          return { rows: [] };
        }

        return client.query(text, values);
      }
    };
    const harness = createHarness();
    const model = createIdpDirectoryWriteModel(harness);

    await expect(
      model.hardenIdpDirectoryReadinessInPostgres(
        baseInput({ createPostgresClient: () => brokenClient, requestBody: hardeningInput() })
      )
    ).rejects.toMatchObject({ status: 503, code: "tenant_identity_configuration_missing" });
    expect(client.queries.map((query) => query.text)).toContain("ROLLBACK");
  });

  it.each([
    [1, "dry-run syncRun write"],
    [2, "dry-run audit"],
    [3, "apply syncRun write"],
    [4, "apply audit"]
  ] as const)("rolls back when the call #%i (%s) dependency throws", async (callNumber, label) => {
    const client = createFakeClient();
    const upsertOperationalRecord = vi.fn(async () => undefined);
    const appendAuditLogEntry = vi.fn(async () => undefined);

    if (label.includes("audit")) {
      const auditCallIndex = label === "dry-run audit" ? 1 : 2;

      for (let call = 1; call < auditCallIndex; call += 1) {
        appendAuditLogEntry.mockImplementationOnce(async () => undefined);
      }
      appendAuditLogEntry.mockImplementationOnce(async () => {
        throw new Error(`call_${callNumber}_failed`);
      });
    } else {
      const upsertCallIndex = label === "dry-run syncRun write" ? 1 : label === "apply syncRun write" ? 2 : 3;

      for (let call = 1; call < upsertCallIndex; call += 1) {
        upsertOperationalRecord.mockImplementationOnce(async () => undefined);
      }
      upsertOperationalRecord.mockImplementationOnce(async () => {
        throw new Error(`call_${callNumber}_failed`);
      });
    }

    const harness = createHarness({ appendAuditLogEntry, upsertOperationalRecord });
    const model = createIdpDirectoryWriteModel(harness);

    await expect(
      model.hardenIdpDirectoryReadinessInPostgres(
        baseInput({ createPostgresClient: () => client, requestBody: hardeningInput() })
      )
    ).rejects.toThrow(`call_${callNumber}_failed`);
    expect(client.queries.map((query) => query.text)).toContain("ROLLBACK");
  });

  it("rolls back when tenantExternalKeyToUuid throws", async () => {
    const client = createFakeClient();
    const harness = createHarness({
      tenantExternalKeyToUuid: vi.fn(async () => {
        throw new Error("tenant_lookup_failed");
      })
    });
    const model = createIdpDirectoryWriteModel(harness);

    await expect(
      model.hardenIdpDirectoryReadinessInPostgres(
        baseInput({ createPostgresClient: () => client, requestBody: hardeningInput() })
      )
    ).rejects.toThrow("tenant_lookup_failed");
    expect(client.queries).toHaveLength(0);
  });

  it("propagates requiredSessionProof failures before opening a transaction", async () => {
    const client = createFakeClient();
    const harness = createHarness({
      requiredSessionProof: vi.fn(() => {
        throw new TestAuthorizationError(401, "session_proof_missing");
      })
    });
    const model = createIdpDirectoryWriteModel(harness);

    await expect(
      model.hardenIdpDirectoryReadinessInPostgres(
        baseInput({ createPostgresClient: () => client, requestBody: hardeningInput() })
      )
    ).rejects.toMatchObject({ status: 401, code: "session_proof_missing" });
    expect(client.queries).toHaveLength(0);
  });

  it("never includes the tenant security policy or raw staff rows in the audit metadata (no secret leakage)", async () => {
    const client = createFakeClient({
      staffRows: [
        {
          email: "old.teacher@northview.edu",
          external_key: "staff_old",
          name: "Old Teacher",
          organization_unit_external_key: null,
          status: "active",
          user_uuid: "55555555-5555-5555-5555-555555555555"
        }
      ]
    });
    const appendAuditLogEntry = vi.fn(
      async (_input: Parameters<IdpDirectoryWriteModelDependencies<TestConfig>["appendAuditLogEntry"]>[0]) => undefined
    );
    const harness = createHarness({ appendAuditLogEntry });
    const model = createIdpDirectoryWriteModel(harness);

    await model.hardenIdpDirectoryReadinessInPostgres(
      baseInput({ createPostgresClient: () => client, requestBody: hardeningInput() })
    );

    for (const [call] of appendAuditLogEntry.mock.calls) {
      const metadata = call.metadata;
      expect(JSON.stringify(metadata)).not.toContain("allowedEmailDomains");
      expect(JSON.stringify(metadata)).not.toContain("old.teacher@northview.edu");
    }
  });
});
