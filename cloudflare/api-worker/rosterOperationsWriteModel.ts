import type { QueryResultRow } from "pg";
import { isRecord, isoTimestamp, nonEmptyString, stringArray } from "./requestPrimitives";
import { sha256Hex } from "./cryptoPrimitives";
import { assertNoOutboxSecretFields } from "./aiOutboxEventPrimitives";
import type { PostgresClientLike } from "./postgresTransaction";
import { withWorkerPostgresTransaction } from "./postgresTransaction";
import type {
  WorkerRosterImportIssueStatus,
  WorkerRosterImportIssueStatusInput
} from "./rosterImportIssuePrimitives";
import type {
  WorkerImplementationChecklistStatusInput,
  WorkerImplementationStepStatus
} from "./implementationChecklistPrimitives";
import type {
  WorkerAdminNotificationStatus,
  WorkerAdminNotificationStatusInput
} from "./adminNotificationPrimitives";

export type {
  WorkerRosterImportIssueStatus,
  WorkerRosterImportIssueStatusInput
} from "./rosterImportIssuePrimitives";
export type {
  WorkerImplementationChecklistStatusInput,
  WorkerImplementationStepStatus
} from "./implementationChecklistPrimitives";
export type {
  WorkerAdminNotificationStatus,
  WorkerAdminNotificationStatusInput
} from "./adminNotificationPrimitives";

/**
 * Slice S22 (`rosterOperationsWriteModel.ts`), the first slice of Wave 5,
 * extracts six functions spanning five closely related sub-domains --
 * roster import issues, roster sync jobs, running a sync/direct-import,
 * admin notification status, and implementation checklist status --
 * because the two "run" functions
 * (`runRosterSyncJobInPostgres`/`runRosterImportInPostgres`) share nearly
 * their entire orchestration helper cluster
 * (`prepareWorkerRosterSyncJobRun`, `writeWorkerRosterImportedEntities`,
 * and ~50 row-mapper/builder/validator helpers), and the plan groups all
 * six under a single module.
 *
 * This is the widest and most intricate dependency surface of any slice
 * to date, found by combining a full-file usage count with a manual
 * call-graph trace (not just line-range counting), confirmed safe by
 * `scripts/dev/verify-extraction-range.py` across 90 declarations in 5
 * non-contiguous ranges before any code was deleted:
 *
 * 1. The six main functions and ~70 of their private helpers sit in two
 *    widely separated locations in the monolith -- a ~1,620-line
 *    "satellite" helper cluster (row mappers, payload validators, audit
 *    metadata builders, id generators) physically ~12,000 lines away from
 *    the six orchestration functions themselves -- mirroring the
 *    satellite pattern already seen in Slices S19-S21, just at roughly
 *    20x the scale.
 * 2. Two functions physically embedded inside that exclusive satellite
 *    cluster are themselves shared and must stay in the monolith:
 *    `adminNotificationFromOperationalRow` (also read by a still-inline
 *    flow that surfaces notifications elsewhere) and
 *    `implementationChecklistItemFromOperationalRow` /
 *    `applyWorkerImplementationChecklistStatusUpdate` /
 *    `workerImplementationChecklistRecordWrite` /
 *    `implementationChecklistAuditMetadata` (all four read/mutated by at
 *    least two other still-inline "readiness hardening" flows that update
 *    checklist items programmatically) -- the same "shared function
 *    embedded mid-cluster" hazard as Slice S20's `insertWorkerPolicyDecision`,
 *    just discovered by tracing call graphs rather than a single grep
 *    pass, since a naive per-range usage count treated these as
 *    "exclusive" until each function's own private helpers (7 for the
 *    admin-notification row mapper, 8 for the checklist row mapper) were
 *    checked for having zero callers of their own within this module.
 *    `applyWorkerAdminNotificationStatusUpdate` and
 *    `adminNotificationAuditMetadata`, despite living in the same
 *    physical neighborhood, remained genuinely exclusive (zero other
 *    callers) and moved with this module.
 * 3. `userRoleFromRow`, `requiredNonNegativeInteger`,
 *    `workerAdminNotificationRecordWrite`, `planUsageFromRow`,
 *    `usageOperationalRecordRowFromQueryRow`, `nextWorkerRosterSyncRunAt`,
 *    `assertOperationalRecordPayloadDigest`, and `canonicalWorkerJson` are
 *    all shared with other still-inline domains (RBAC role mapping, tenant
 *    plan-usage reporting, generic operational-record digest sealing) and
 *    stay injected. `teacherSeatUserInsertSql`, `userRolesInsertSql`,
 *    `classroomCreateInsertSql`, `studentUserInsertSql`, and
 *    `studentClassroomCountUpdateSql` are the core user/classroom/student
 *    creation SQL primitives already shared with Slice S11's
 *    `rosterIdentityWriteModel.ts` and a still-inline adoption-readiness
 *    hardening flow that auto-provisions roster entities, confirmed by a
 *    full-file usage count showing call sites in both places beyond this
 *    module's own two usages (`runRosterSyncJobInPostgres`'s inline
 *    create loops and `writeWorkerRosterImportedEntities`).
 *    `assertNoOutboxSecretFields` is imported directly from the
 *    already-extracted `aiOutboxEventPrimitives.ts`, and `sha256Hex` from
 *    `cryptoPrimitives.ts`, matching the Slice S17/S20/S21 precedent for
 *    already-extracted primitives.
 *
 * The ten SQL constants exclusive to this module
 * (`rosterImportIssueForStatusForUpdateSql`,
 * `rosterImportRunForIdempotencyForUpdateSql`, `rosterSyncJobForUpdateSql`,
 * `rosterSyncJobRunOrganizationUnitsSql`, `rosterSyncJobRunStaffSql`,
 * `rosterSyncJobRunClassroomsSql`, `rosterSyncJobRunStudentsSql`,
 * `rosterSyncJobRunActiveAssignmentsSql`,
 * `adminNotificationForStatusForUpdateSql`, and
 * `implementationChecklistItemForStatusForUpdateSql`) sit in one
 * contiguous block in the monolith's SQL-constants section, confirmed
 * exclusive by a full-file usage count showing only this module's own
 * call sites for each.
 */

const rosterImportIssueForStatusForUpdateSql = `
SELECT records.external_key, records.record_type, records.status, records.title,
  records.payload, records.payload_sha256, records.payload_integrity_version, records.updated_at
FROM enterprise_operational_records records
WHERE records.tenant_id = $1
  AND records.record_type = 'roster_import_issue'
  AND records.external_key = $2
  AND records.deleted_at IS NULL
FOR UPDATE
`;
const rosterImportRunForIdempotencyForUpdateSql = `
SELECT records.external_key, records.record_type, records.status, records.title,
  records.payload, records.payload_sha256, records.payload_integrity_version, records.updated_at
FROM enterprise_operational_records records
WHERE records.tenant_id = $1
  AND records.record_type = 'roster_import_run'
  AND records.payload->>'idempotencyKey' = $2
  AND records.deleted_at IS NULL
ORDER BY records.occurred_at DESC NULLS LAST, records.updated_at DESC, records.external_key DESC
LIMIT 1
FOR UPDATE OF records
`;
const rosterSyncJobForUpdateSql = `
SELECT records.external_key, records.record_type, records.status, records.title,
  records.payload, records.payload_sha256, records.payload_integrity_version, records.updated_at
FROM enterprise_operational_records records
WHERE records.tenant_id = $1
  AND records.record_type = 'roster_sync_job'
  AND records.external_key = $2
  AND records.deleted_at IS NULL
FOR UPDATE
`;
const rosterSyncJobRunOrganizationUnitsSql = `
/* roster_sync_job_run_organization_units */
SELECT units.id::text AS organization_unit_uuid,
  units.external_key AS organization_unit_external_key,
  units.name,
  units.status,
  units.type
FROM enterprise_organization_units units
WHERE units.tenant_id = $1
  AND units.deleted_at IS NULL
ORDER BY
  CASE WHEN units.type = 'school' THEN 0 ELSE 1 END,
  units.name ASC,
  units.external_key ASC
FOR UPDATE
`;
const rosterSyncJobRunStaffSql = `
/* roster_sync_job_run_staff */
SELECT users.id::text AS user_uuid,
  users.external_key AS user_external_key,
  users.email::text AS email,
  users.name,
  users.status,
  organization_units.id::text AS organization_unit_uuid,
  organization_units.external_key AS organization_unit_external_key,
  COALESCE((
    SELECT array_agg(roles.role ORDER BY roles.role)
    FROM enterprise_user_roles roles
    WHERE roles.user_id = users.id
      AND roles.tenant_id = users.tenant_id
  ), '{}') AS roles
FROM enterprise_users users
LEFT JOIN enterprise_organization_units organization_units
  ON organization_units.id = users.organization_unit_id
  AND organization_units.tenant_id = users.tenant_id
  AND organization_units.deleted_at IS NULL
WHERE users.tenant_id = $1
  AND users.user_type = 'staff'
  AND users.deleted_at IS NULL
FOR UPDATE OF users
`;
const rosterSyncJobRunClassroomsSql = `
/* roster_sync_job_run_classrooms */
SELECT classrooms.id::text AS classroom_uuid,
  classrooms.external_key AS classroom_external_key,
  classrooms.name,
  classrooms.grade_level,
  classrooms.student_count,
  classrooms.subject_focus,
  classrooms.status,
  organization_units.id::text AS organization_unit_uuid,
  organization_units.external_key AS organization_unit_external_key,
  teachers.id::text AS teacher_user_uuid,
  teachers.external_key AS teacher_external_key
FROM enterprise_classrooms classrooms
LEFT JOIN enterprise_organization_units organization_units
  ON organization_units.id = classrooms.organization_unit_id
  AND organization_units.tenant_id = classrooms.tenant_id
  AND organization_units.deleted_at IS NULL
LEFT JOIN enterprise_users teachers
  ON teachers.id = classrooms.teacher_user_id
  AND teachers.tenant_id = classrooms.tenant_id
  AND teachers.deleted_at IS NULL
WHERE classrooms.tenant_id = $1
  AND classrooms.deleted_at IS NULL
FOR UPDATE OF classrooms
`;
const rosterSyncJobRunStudentsSql = `
/* roster_sync_job_run_students */
SELECT users.id::text AS user_uuid,
  users.external_key AS user_external_key,
  users.name,
  users.status,
  users.metadata,
  organization_units.id::text AS organization_unit_uuid,
  organization_units.external_key AS organization_unit_external_key
FROM enterprise_users users
LEFT JOIN enterprise_organization_units organization_units
  ON organization_units.id = users.organization_unit_id
  AND organization_units.tenant_id = users.tenant_id
  AND organization_units.deleted_at IS NULL
WHERE users.tenant_id = $1
  AND users.user_type = 'student'
  AND users.deleted_at IS NULL
FOR UPDATE OF users
`;
const rosterSyncJobRunActiveAssignmentsSql = `
/* roster_sync_job_run_active_assignments */
SELECT assignments.settings->>'classroomId' AS classroom_external_key,
  COUNT(*)::int AS active_assignments
FROM enterprise_assignments assignments
WHERE assignments.tenant_id = $1
  AND assignments.deleted_at IS NULL
  AND assignments.status <> 'closed'
  AND assignments.settings->>'classroomId' IS NOT NULL
GROUP BY assignments.settings->>'classroomId'
`;
const adminNotificationForStatusForUpdateSql = `
SELECT records.external_key, records.record_type, records.status, records.title,
  records.payload, records.payload_sha256, records.payload_integrity_version, records.updated_at
FROM enterprise_operational_records records
WHERE records.tenant_id = $1
  AND records.record_type = 'admin_notification'
  AND records.external_key = $2
  AND records.deleted_at IS NULL
FOR UPDATE
`;
const implementationChecklistItemForStatusForUpdateSql = `
SELECT records.external_key, records.record_type, records.status, records.title,
  records.payload, records.payload_sha256, records.payload_integrity_version, records.updated_at
FROM enterprise_operational_records records
WHERE records.tenant_id = $1
  AND records.record_type = 'implementation_checklist_item'
  AND records.external_key = $2
  AND records.deleted_at IS NULL
FOR UPDATE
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

export type OperationalRecordDigestRow = QueryResultRow & {
  external_key: string;
  payload: unknown;
  payload_integrity_version: string | null;
  payload_sha256: string | null;
  record_type: string | null;
};

export type UsageOperationalRecordRow = OperationalRecordDigestRow & {
  severity: string | null;
  status: string | null;
  title: string | null;
  updated_at: Date | string | null;
};

export type WorkerOrganizationPlanUsage = {
  organizationUnitId: string;
  organizationUnitName: string;
  teacherSeatsUsed: number;
  teacherSeatLimit: number;
  studentsUsed: number;
  studentLimit: number;
};

export type WorkerPlanUsageSnapshot = {
  organizationUsage: WorkerOrganizationPlanUsage[];
  studentLimit: number;
  studentsUsed: number;
  teacherSeatLimit: number;
  teacherSeatsUsed: number;
};

export type EnterpriseRole =
  | "owner"
  | "school_admin"
  | "curriculum_lead"
  | "teacher"
  | "student"
  | "reviewer";

export type RosterImportIssueOperationalRow = OperationalRecordDigestRow & {
  status: string | null;
  title: string | null;
  updated_at: Date | string | null;
};

export type RosterImportRunOperationalRow = OperationalRecordDigestRow & {
  status: string | null;
  title: string | null;
  updated_at: Date | string | null;
};

export type RosterSyncJobOperationalRow = OperationalRecordDigestRow & {
  status: string | null;
  title: string | null;
  updated_at: Date | string | null;
};

export type AdminNotificationOperationalRow = OperationalRecordDigestRow & {
  status: string | null;
  title: string | null;
  updated_at: Date | string | null;
};

export type ImplementationChecklistOperationalRow = OperationalRecordDigestRow & {
  status: string | null;
  title: string | null;
  updated_at: Date | string | null;
};

export type WorkerRosterImportIssueRowType = "teacher" | "classroom" | "student";
export type WorkerRosterImportIssueLevel = "warning" | "error";

export type WorkerRosterImportIssue = {
  field?: string;
  level: WorkerRosterImportIssueLevel;
  message: string;
  rowIndex: number;
  rowType: WorkerRosterImportIssueRowType;
};

export type WorkerRosterImportIssueQueueItem = {
  createdAt: string;
  id: string;
  importRunId: string;
  issue: WorkerRosterImportIssue;
  resolutionNote?: string;
  resolvedAt?: string;
  resolvedByName?: string;
  status: WorkerRosterImportIssueStatus;
  tenantId: string;
  updatedAt?: string;
};

export type WorkerRosterImportSource = "sis" | "csv" | "manual";
export type WorkerRosterImportMode = "dry_run" | "apply";
export type WorkerRosterImportRole = EnterpriseRole | "reviewer";
export type WorkerRosterImportRunStatus = "validated" | "applied" | "blocked";
export type WorkerRosterSyncRunStatus = "completed" | "blocked" | "failed";
export type WorkerRosterSyncJobStatus = "scheduled" | "paused" | "running" | "needs_attention";
export type WorkerRosterSyncFrequency = "manual" | "hourly" | "daily" | "weekly";

export type WorkerRosterImportTeacherRow = {
  email: string;
  name: string;
  organizationUnitId?: string;
  roles?: WorkerRosterImportRole[];
};
export type WorkerRosterImportClassroomRow = {
  gradeLevel: string;
  name: string;
  organizationUnitId?: string;
  studentCount?: number;
  subjectFocus: string[];
  teacherEmail?: string;
  teacherId?: string;
};
export type WorkerRosterImportStudentRow = {
  classroomId?: string;
  classroomName?: string;
  gradeLevel: string;
  name: string;
  organizationUnitId?: string;
};
export type WorkerRosterSyncPayload = {
  classrooms: WorkerRosterImportClassroomRow[];
  students: WorkerRosterImportStudentRow[];
  teachers: WorkerRosterImportTeacherRow[];
};
export type WorkerRosterImportInput = WorkerRosterSyncPayload & {
  idempotencyKey?: string;
  mode: WorkerRosterImportMode;
  source: WorkerRosterImportSource;
};
export type WorkerRosterSyncJob = {
  enabled: boolean;
  frequency: WorkerRosterSyncFrequency;
  id: string;
  lastRunAt?: string;
  lastRunStatus?: WorkerRosterSyncRunStatus;
  mode: WorkerRosterImportMode;
  nextRunAt?: string;
  providerName: string;
  samplePayload: WorkerRosterSyncPayload;
  source: WorkerRosterImportSource;
  status: WorkerRosterSyncJobStatus;
  tenantId: string;
  updatedAt: string;
};
export type WorkerRosterSyncJobInput = {
  enabled: boolean;
  frequency: WorkerRosterSyncFrequency;
  id?: string;
  mode: WorkerRosterImportMode;
  nextRunAt?: string;
  providerName: string;
  samplePayload: WorkerRosterSyncPayload;
  source: WorkerRosterImportSource;
};
export type WorkerRosterImportSummary = {
  classroomsSkipped: number;
  classroomsToCreate: number;
  conflicts: number;
  errors: number;
  studentsSkipped: number;
  studentsToCreate: number;
  teachersSkipped: number;
  teachersToCreate: number;
  warnings: number;
};
export type WorkerRosterImportRun = {
  appliedAt?: string;
  createdAt: string;
  id: string;
  idempotencyKey?: string;
  idempotentReplayOf?: string;
  issues: WorkerRosterImportIssue[];
  mode: WorkerRosterImportMode;
  payloadHash: string;
  requestedById: string;
  requestedByName: string;
  source: WorkerRosterImportSource;
  status: WorkerRosterImportRunStatus;
  summary: WorkerRosterImportSummary;
  tenantId: string;
};
export type WorkerRosterSyncRun = {
  completedAt: string;
  errorMessage?: string;
  id: string;
  importRunId: string;
  issueCount: number;
  jobId: string;
  mode: WorkerRosterImportMode;
  providerName: string;
  source: WorkerRosterImportSource;
  startedAt: string;
  status: WorkerRosterSyncRunStatus;
  summary: WorkerRosterImportSummary;
  tenantId: string;
};

export type WorkerAdminNotificationSeverity = "info" | "warning" | "critical";
export type WorkerAdminNotificationCategory =
  | "roster_sync"
  | "roster_import"
  | "launch_readiness"
  | "customer_success"
  | "review_queue"
  | "incident_response"
  | "service_health"
  | "security"
  | "policy"
  | "billing";

export type WorkerAdminNotification = {
  category: WorkerAdminNotificationCategory;
  createdAt: string;
  entityId?: string;
  entityType?: string;
  id: string;
  message: string;
  readAt?: string;
  resolvedAt?: string;
  severity: WorkerAdminNotificationSeverity;
  status: WorkerAdminNotificationStatus;
  tenantId: string;
  title: string;
};

export type WorkerImplementationStepCategory =
  | "tenant_setup"
  | "identity_security"
  | "organization"
  | "roster"
  | "billing"
  | "data_governance"
  | "lms"
  | "training";

export type WorkerImplementationChecklistItem = {
  blockerNote?: string;
  category: WorkerImplementationStepCategory;
  completedAt?: string;
  description: string;
  dueAt?: string;
  id: string;
  ownerRole: EnterpriseRole;
  required: boolean;
  status: WorkerImplementationStepStatus;
  tenantId: string;
  title: string;
  updatedAt?: string;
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

const rosterSyncSources = new Set<WorkerRosterImportSource>(["sis", "csv"]);
const rosterImportSources = new Set<WorkerRosterImportSource>(["sis", "csv", "manual"]);
const rosterSyncModes = new Set<WorkerRosterImportMode>(["dry_run", "apply"]);
const rosterSyncImportRoles = new Set<WorkerRosterImportRole>([
  "owner",
  "school_admin",
  "curriculum_lead",
  "teacher",
  "student",
  "reviewer"
]);
const rosterSyncRunStatuses = new Set<WorkerRosterSyncRunStatus>([
  "completed",
  "blocked",
  "failed"
]);
const rosterSyncJobStatuses = new Set<WorkerRosterSyncJobStatus>([
  "scheduled",
  "paused",
  "running",
  "needs_attention"
]);
const workerRosterSyncFrequencies = new Set<WorkerRosterSyncFrequency>([
  "manual",
  "hourly",
  "daily",
  "weekly"
]);
const rosterImportIssueRowTypes = new Set<WorkerRosterImportIssueRowType>([
  "teacher",
  "classroom",
  "student"
]);
const rosterImportIssueLevels = new Set<WorkerRosterImportIssueLevel>([
  "warning",
  "error"
]);
const rosterImportIssueStatuses = new Set<WorkerRosterImportIssueStatus>([
  "open",
  "resolved",
  "ignored"
]);

function booleanValue(value: unknown, fallback: boolean): boolean {
  return typeof value === "boolean" ? value : fallback;
}

export type RosterOperationsWriteModelDependencies<Config> = {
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
  assertOperationalRecordPayloadDigest(row: OperationalRecordDigestRow): Promise<void>;
  authorizeWorkerSessionForRoute(input: {
    audience: string;
    client: PostgresClientLike;
    config: Config;
    now: Date;
    permission: "roster.manage" | "implementation.manage";
    request: Request;
    sessionProof: string;
    tenantExternalKey: string;
    tenantUuid: string;
  }): Promise<WorkerSessionAuthority>;
  adminNotificationFromOperationalRow(input: {
    row: AdminNotificationOperationalRow;
    tenantExternalKey: string;
  }): Promise<WorkerAdminNotification>;
  applyWorkerImplementationChecklistStatusUpdate(input: {
    item: WorkerImplementationChecklistItem;
    now: string;
    request: WorkerImplementationChecklistStatusInput;
  }): WorkerImplementationChecklistItem;
  canonicalWorkerJson(value: unknown): string;
  classroomCreateInsertSql: string;
  createAuthorizationError(status: 400 | 401 | 403 | 404 | 409 | 503, code: string): Error;
  implementationChecklistAuditMetadata(
    item: WorkerImplementationChecklistItem,
    request: WorkerImplementationChecklistStatusInput
  ): Record<string, string | number | boolean | null>;
  implementationChecklistItemFromOperationalRow(input: {
    row: ImplementationChecklistOperationalRow;
    tenantExternalKey: string;
  }): Promise<WorkerImplementationChecklistItem>;
  nextWorkerRosterSyncRunAt(frequency: WorkerRosterSyncFrequency, from: Date): string | undefined;
  planUsageFromRow(row: UsageOperationalRecordRow, tenantExternalKey: string): Promise<WorkerPlanUsageSnapshot>;
  requiredNonNegativeInteger(value: unknown, code: string): number;
  rosterSyncPayload(value: unknown): WorkerRosterSyncPayload;
  assertRosterSyncPayloadAllowed(input: Pick<WorkerRosterSyncJobInput, "enabled" | "samplePayload">): void;
  requiredSessionProof(request: Request): string;
  serviceName: string;
  studentClassroomCountUpdateSql: string;
  studentUserInsertSql: string;
  teacherSeatUserInsertSql: string;
  tenantExternalKeyToUuid(scope: string, externalKey: string | undefined): Promise<string>;
  upsertOperationalRecord(input: {
    client: PostgresClientLike;
    record: WorkerOperationalRecordWrite;
    tenantUuid: string;
  }): Promise<unknown>;
  usageOperationalRecordRowFromQueryRow(row: QueryResultRow, fallbackRecordType: string): UsageOperationalRecordRow;
  usageReportPlanUsageSql: string;
  userRoleFromRow(row: QueryResultRow): EnterpriseRole;
  userRolesInsertSql: string;
  workerAdminNotificationRecordWrite(input: {
    notification: WorkerAdminNotification;
    occurredAt: string;
  }): WorkerOperationalRecordWrite;
  workerImplementationChecklistRecordWrite(input: {
    item: WorkerImplementationChecklistItem;
    occurredAt: string;
  }): WorkerOperationalRecordWrite;
};

export function createRosterOperationsWriteModel<Config>(
  dependencies: RosterOperationsWriteModelDependencies<Config>
): {
  runRosterImportInPostgres(input: {
    audience: string;
    config: Config;
    connectionString: string;
    createPostgresClient(connectionString: string): PostgresClientLike;
    now: Date;
    request: Request;
    requestBody: WorkerRosterImportInput;
    requestId: string;
    tenantExternalKey: string;
  }): Promise<WorkerRosterImportRun>;
  runRosterSyncJobInPostgres(input: {
    audience: string;
    config: Config;
    connectionString: string;
    createPostgresClient(connectionString: string): PostgresClientLike;
    jobId: string;
    now: Date;
    request: Request;
    requestId: string;
    tenantExternalKey: string;
  }): Promise<{
    importRun: WorkerRosterImportRun;
    syncRun: WorkerRosterSyncRun;
  }>;
  updateAdminNotificationStatusInPostgres(input: {
    audience: string;
    config: Config;
    connectionString: string;
    createPostgresClient(connectionString: string): PostgresClientLike;
    notificationId: string;
    now: Date;
    request: Request;
    requestId: string;
    status: WorkerAdminNotificationStatusInput["status"];
    tenantExternalKey: string;
  }): Promise<WorkerAdminNotification>;
  updateImplementationChecklistItemInPostgres(input: {
    audience: string;
    config: Config;
    connectionString: string;
    createPostgresClient(connectionString: string): PostgresClientLike;
    itemId: string;
    now: Date;
    request: Request;
    requestBody: WorkerImplementationChecklistStatusInput;
    requestId: string;
    tenantExternalKey: string;
  }): Promise<WorkerImplementationChecklistItem>;
  updateRosterImportIssueStatusInPostgres(input: {
    audience: string;
    config: Config;
    connectionString: string;
    createPostgresClient(connectionString: string): PostgresClientLike;
    issueId: string;
    now: Date;
    request: Request;
    requestBody: WorkerRosterImportIssueStatusInput;
    requestId: string;
    tenantExternalKey: string;
  }): Promise<WorkerRosterImportIssueQueueItem>;
  upsertRosterSyncJobInPostgres(input: {
    audience: string;
    config: Config;
    connectionString: string;
    createPostgresClient(connectionString: string): PostgresClientLike;
    now: Date;
    request: Request;
    requestBody: WorkerRosterSyncJobInput;
    requestId: string;
    tenantExternalKey: string;
  }): Promise<WorkerRosterSyncJob>;
} {
  function rosterImportIssueInvalidPayload(): Error {
    return new Error("invalid_roster_import_issue_operational_payload");
  }

  function rosterImportIssueStatus(
    value: unknown,
    fallback: unknown
  ): WorkerRosterImportIssueStatus {
    const candidate = nonEmptyString(value) ?? nonEmptyString(fallback);

    if (!candidate || !rosterImportIssueStatuses.has(candidate as WorkerRosterImportIssueStatus)) {
      throw rosterImportIssueInvalidPayload();
    }

    return candidate as WorkerRosterImportIssueStatus;
  }

  function rosterImportIssueRowType(value: unknown): WorkerRosterImportIssueRowType {
    const candidate = nonEmptyString(value);

    if (!candidate || !rosterImportIssueRowTypes.has(candidate as WorkerRosterImportIssueRowType)) {
      throw rosterImportIssueInvalidPayload();
    }

    return candidate as WorkerRosterImportIssueRowType;
  }

  function rosterImportIssueLevel(value: unknown): WorkerRosterImportIssueLevel {
    const candidate = nonEmptyString(value);

    if (!candidate || !rosterImportIssueLevels.has(candidate as WorkerRosterImportIssueLevel)) {
      throw rosterImportIssueInvalidPayload();
    }

    return candidate as WorkerRosterImportIssueLevel;
  }

  function requiredRosterImportIssueText(value: unknown, maxLength = 240): string {
    const candidate = nonEmptyString(value);

    if (!candidate || candidate.length > maxLength) {
      throw rosterImportIssueInvalidPayload();
    }

    return candidate;
  }

  function optionalRosterImportIssueText(value: unknown, maxLength = 500): string | undefined {
    const candidate = nonEmptyString(value);

    if (!candidate) {
      return undefined;
    }

    if (candidate.length > maxLength) {
      throw rosterImportIssueInvalidPayload();
    }

    return candidate;
  }

  function rosterImportIssueTimestamp(value: unknown, fallback?: unknown): string {
    const timestamp = isoTimestamp(value) ?? isoTimestamp(fallback);

    if (!timestamp) {
      throw rosterImportIssueInvalidPayload();
    }

    return timestamp;
  }

  function rosterImportIssueRowIndex(value: unknown): number {
    const index = typeof value === "number" ? value : Number(value);

    if (!Number.isSafeInteger(index) || index < 0 || index > 1_000_000) {
      throw rosterImportIssueInvalidPayload();
    }

    return index;
  }

  function rosterImportIssueDetailFromPayload(payload: Record<string, unknown>): WorkerRosterImportIssue {
    return {
      ...(optionalRosterImportIssueText(payload.field, 120)
        ? { field: optionalRosterImportIssueText(payload.field, 120) }
        : {}),
      level: rosterImportIssueLevel(payload.level),
      message: requiredRosterImportIssueText(payload.message, 1000),
      rowIndex: rosterImportIssueRowIndex(payload.rowIndex),
      rowType: rosterImportIssueRowType(payload.rowType)
    };
  }

  async function rosterImportIssueFromOperationalRow(input: {
    row: RosterImportIssueOperationalRow;
    tenantExternalKey: string;
  }): Promise<WorkerRosterImportIssueQueueItem> {
    await dependencies.assertOperationalRecordPayloadDigest(input.row);

    if (input.row.record_type !== "roster_import_issue" || !isRecord(input.row.payload)) {
      throw rosterImportIssueInvalidPayload();
    }

    const payload = input.row.payload;
    const id = requiredRosterImportIssueText(payload.id);
    const tenantId = requiredRosterImportIssueText(payload.tenantId);

    if (id !== input.row.external_key || tenantId !== input.tenantExternalKey) {
      throw rosterImportIssueInvalidPayload();
    }

    if (!isRecord(payload.issue)) {
      throw rosterImportIssueInvalidPayload();
    }

    const updatedAt = isoTimestamp(payload.updatedAt) ?? isoTimestamp(input.row.updated_at);
    const issue: WorkerRosterImportIssueQueueItem = {
      createdAt: rosterImportIssueTimestamp(payload.createdAt, input.row.updated_at),
      id,
      importRunId: requiredRosterImportIssueText(payload.importRunId),
      issue: rosterImportIssueDetailFromPayload(payload.issue),
      ...(optionalRosterImportIssueText(payload.resolutionNote)
        ? { resolutionNote: optionalRosterImportIssueText(payload.resolutionNote) }
        : {}),
      ...(isoTimestamp(payload.resolvedAt) ? { resolvedAt: isoTimestamp(payload.resolvedAt) } : {}),
      ...(optionalRosterImportIssueText(payload.resolvedByName, 120)
        ? { resolvedByName: optionalRosterImportIssueText(payload.resolvedByName, 120) }
        : {}),
      status: rosterImportIssueStatus(payload.status, input.row.status),
      tenantId,
      ...(updatedAt ? { updatedAt } : {})
    };

    return issue;
  }

  function applyWorkerRosterImportIssueStatusUpdate(input: {
    actorName: string;
    issue: WorkerRosterImportIssueQueueItem;
    now: string;
    request: WorkerRosterImportIssueStatusInput;
  }): WorkerRosterImportIssueQueueItem {
    const { resolutionNote: _resolutionNote, ...issueWithoutResolutionNote } = input.issue;

    return {
      ...issueWithoutResolutionNote,
      ...(input.request.resolutionNote ? { resolutionNote: input.request.resolutionNote } : {}),
      resolvedAt: input.now,
      resolvedByName: input.actorName,
      status: input.request.status,
      updatedAt: input.now
    };
  }

  function workerRosterImportIssueRecordWrite(input: {
    issue: WorkerRosterImportIssueQueueItem;
    occurredAt: string;
  }): WorkerOperationalRecordWrite {
    return {
      externalKey: input.issue.id,
      occurredAt: input.occurredAt,
      orderIndex: 0,
      payload: { ...input.issue },
      recordType: "roster_import_issue",
      relatedEntityId: input.issue.importRunId,
      relatedEntityType: "roster_import",
      severity: input.issue.issue.level,
      status: input.issue.status,
      title: "Roster issue"
    };
  }

  function rosterImportIssueAuditMetadata(
    request: WorkerRosterImportIssueStatusInput
  ): Record<string, string | number | boolean | null> {
    return {
      resolutionNote: request.resolutionNote ?? null,
      status: request.status
    };
  }

  function rosterImportRunInvalidPayload(): Error {
    return new Error("invalid_roster_import_run_operational_payload");
  }

  function storedRosterImportSource(value: unknown): WorkerRosterImportSource {
    const candidate = nonEmptyString(value);

    if (candidate && rosterImportSources.has(candidate as WorkerRosterImportSource)) {
      return candidate as WorkerRosterImportSource;
    }

    throw rosterImportRunInvalidPayload();
  }

  function storedRosterImportMode(value: unknown): WorkerRosterImportMode {
    const candidate = nonEmptyString(value);

    if (candidate && rosterSyncModes.has(candidate as WorkerRosterImportMode)) {
      return candidate as WorkerRosterImportMode;
    }

    throw rosterImportRunInvalidPayload();
  }

  function storedRosterImportStatus(value: unknown, fallback: unknown): WorkerRosterImportRunStatus {
    const candidate = nonEmptyString(value) ?? nonEmptyString(fallback);

    if (
      candidate &&
      (candidate === "applied" || candidate === "blocked" || candidate === "validated")
    ) {
      return candidate;
    }

    throw rosterImportRunInvalidPayload();
  }

  function storedRosterImportSummary(value: unknown): WorkerRosterImportSummary {
    if (!isRecord(value)) {
      throw rosterImportRunInvalidPayload();
    }

    return {
      classroomsSkipped: dependencies.requiredNonNegativeInteger(value.classroomsSkipped, "roster_import_run_summary"),
      classroomsToCreate: dependencies.requiredNonNegativeInteger(value.classroomsToCreate, "roster_import_run_summary"),
      conflicts: dependencies.requiredNonNegativeInteger(value.conflicts, "roster_import_run_summary"),
      errors: dependencies.requiredNonNegativeInteger(value.errors, "roster_import_run_summary"),
      studentsSkipped: dependencies.requiredNonNegativeInteger(value.studentsSkipped, "roster_import_run_summary"),
      studentsToCreate: dependencies.requiredNonNegativeInteger(value.studentsToCreate, "roster_import_run_summary"),
      teachersSkipped: dependencies.requiredNonNegativeInteger(value.teachersSkipped, "roster_import_run_summary"),
      teachersToCreate: dependencies.requiredNonNegativeInteger(value.teachersToCreate, "roster_import_run_summary"),
      warnings: dependencies.requiredNonNegativeInteger(value.warnings, "roster_import_run_summary")
    };
  }

  function storedRosterImportIssues(value: unknown): WorkerRosterImportIssue[] {
    if (!Array.isArray(value) || value.length > 1_500) {
      throw rosterImportRunInvalidPayload();
    }

    try {
      return value.map((issue) => {
        if (!isRecord(issue)) {
          throw rosterImportRunInvalidPayload();
        }

        return rosterImportIssueDetailFromPayload(issue);
      });
    } catch {
      throw rosterImportRunInvalidPayload();
    }
  }

  function assertStoredRosterImportRunLifecycle(input: {
    issues: WorkerRosterImportIssue[];
    run: WorkerRosterImportRun;
  }): void {
    const errors = input.issues.filter((issue) => issue.level === "error").length;
    const warnings = input.issues.filter((issue) => issue.level === "warning").length;

    if (
      input.run.summary.errors !== errors ||
      input.run.summary.warnings !== warnings ||
      input.run.summary.conflicts !==
        input.issues.filter((issue) => /already exists|duplicate/i.test(issue.message)).length ||
      (input.run.status === "applied" &&
        (input.run.mode !== "apply" || !input.run.appliedAt || input.run.summary.errors > 0)) ||
      (input.run.status === "validated" &&
        (input.run.mode !== "dry_run" || input.run.appliedAt || input.run.summary.errors > 0)) ||
      (input.run.status === "blocked" &&
        (input.run.appliedAt || input.run.summary.errors === 0))
    ) {
      throw rosterImportRunInvalidPayload();
    }
  }

  async function rosterImportRunFromOperationalRow(input: {
    row: RosterImportRunOperationalRow;
    tenantExternalKey: string;
  }): Promise<WorkerRosterImportRun> {
    await dependencies.assertOperationalRecordPayloadDigest(input.row);

    if (input.row.record_type !== "roster_import_run" || !isRecord(input.row.payload)) {
      throw rosterImportRunInvalidPayload();
    }

    const payload = input.row.payload;
    const id = requiredRosterSyncJobText(payload.id);
    const tenantId = requiredRosterSyncJobText(payload.tenantId);
    const status = storedRosterImportStatus(payload.status, input.row.status);
    const createdAt = isoTimestamp(payload.createdAt);
    const appliedAt = isoTimestamp(payload.appliedAt);
    const issues = storedRosterImportIssues(payload.issues);
    const idempotencyKey = nonEmptyString(payload.idempotencyKey);
    const idempotentReplayOf = nonEmptyString(payload.idempotentReplayOf);

    if (
      (idempotencyKey && (idempotencyKey.length < 8 || idempotencyKey.length > 120)) ||
      (idempotentReplayOf && idempotentReplayOf.length > 160)
    ) {
      throw rosterImportRunInvalidPayload();
    }

    const run: WorkerRosterImportRun = {
      ...(appliedAt ? { appliedAt } : {}),
      createdAt: createdAt ?? "",
      id,
      ...(idempotencyKey ? { idempotencyKey } : {}),
      ...(idempotentReplayOf ? { idempotentReplayOf } : {}),
      issues,
      mode: storedRosterImportMode(payload.mode),
      payloadHash: requiredRosterSyncJobText(payload.payloadHash, 180),
      requestedById: requiredRosterSyncJobText(payload.requestedById),
      requestedByName: requiredRosterSyncJobText(payload.requestedByName),
      source: storedRosterImportSource(payload.source),
      status,
      summary: storedRosterImportSummary(payload.summary),
      tenantId
    };

    if (
      id !== input.row.external_key ||
      tenantId !== input.tenantExternalKey ||
      !createdAt ||
      (appliedAt && Date.parse(appliedAt) < Date.parse(createdAt)) ||
      (input.row.status && input.row.status !== status)
    ) {
      throw rosterImportRunInvalidPayload();
    }

    assertStoredRosterImportRunLifecycle({
      issues,
      run
    });

    return run;
  }

  function rosterSyncJobInvalidPayload(): Error {
    return new Error("invalid_roster_sync_job_operational_payload");
  }

  function requiredRosterSyncJobText(value: unknown, maxLength = 240): string {
    const candidate = nonEmptyString(value);

    if (!candidate || candidate.length > maxLength) {
      throw rosterSyncJobInvalidPayload();
    }

    return candidate;
  }

  function optionalRosterSyncJobTimestamp(value: unknown): string | undefined {
    const timestamp = isoTimestamp(value);

    if (value !== undefined && value !== null && value !== "" && !timestamp) {
      throw rosterSyncJobInvalidPayload();
    }

    return timestamp;
  }

  function storedRosterSyncSource(value: unknown): WorkerRosterImportSource {
    const candidate = nonEmptyString(value);

    if (candidate && rosterSyncSources.has(candidate as WorkerRosterImportSource)) {
      return candidate as WorkerRosterImportSource;
    }

    throw rosterSyncJobInvalidPayload();
  }

  function storedRosterSyncMode(value: unknown): WorkerRosterImportMode {
    const candidate = nonEmptyString(value);

    if (candidate && rosterSyncModes.has(candidate as WorkerRosterImportMode)) {
      return candidate as WorkerRosterImportMode;
    }

    throw rosterSyncJobInvalidPayload();
  }

  function storedRosterSyncFrequency(value: unknown): WorkerRosterSyncFrequency {
    const candidate = nonEmptyString(value);

    if (candidate && workerRosterSyncFrequencies.has(candidate as WorkerRosterSyncFrequency)) {
      return candidate as WorkerRosterSyncFrequency;
    }

    throw rosterSyncJobInvalidPayload();
  }

  function storedRosterSyncJobStatus(
    value: unknown,
    fallback: unknown
  ): WorkerRosterSyncJobStatus {
    const candidate = nonEmptyString(value) ?? nonEmptyString(fallback);

    if (candidate && rosterSyncJobStatuses.has(candidate as WorkerRosterSyncJobStatus)) {
      return candidate as WorkerRosterSyncJobStatus;
    }

    throw rosterSyncJobInvalidPayload();
  }

  function storedRosterSyncRunStatus(value: unknown): WorkerRosterSyncRunStatus | undefined {
    const candidate = nonEmptyString(value);

    if (!candidate) {
      return undefined;
    }

    if (rosterSyncRunStatuses.has(candidate as WorkerRosterSyncRunStatus)) {
      return candidate as WorkerRosterSyncRunStatus;
    }

    throw rosterSyncJobInvalidPayload();
  }

  function storedRosterSyncPayload(value: unknown): WorkerRosterSyncPayload {
    try {
      return dependencies.rosterSyncPayload(value);
    } catch {
      throw rosterSyncJobInvalidPayload();
    }
  }

  async function rosterSyncJobFromOperationalRow(input: {
    row: RosterSyncJobOperationalRow;
    tenantExternalKey: string;
  }): Promise<WorkerRosterSyncJob> {
    await dependencies.assertOperationalRecordPayloadDigest(input.row);

    if (input.row.record_type !== "roster_sync_job" || !isRecord(input.row.payload)) {
      throw rosterSyncJobInvalidPayload();
    }

    const payload = input.row.payload;
    const id = requiredRosterSyncJobText(payload.id);
    const tenantId = requiredRosterSyncJobText(payload.tenantId);
    const status = storedRosterSyncJobStatus(payload.status, input.row.status);
    const updatedAt = isoTimestamp(payload.updatedAt) ?? isoTimestamp(input.row.updated_at);
    const lastRunStatus = storedRosterSyncRunStatus(payload.lastRunStatus);

    if (
      id !== input.row.external_key ||
      tenantId !== input.tenantExternalKey ||
      !updatedAt ||
      (input.row.status && input.row.status !== status)
    ) {
      throw rosterSyncJobInvalidPayload();
    }

    const job: WorkerRosterSyncJob = {
      enabled: booleanValue(payload.enabled, false),
      frequency: storedRosterSyncFrequency(payload.frequency),
      id,
      ...(optionalRosterSyncJobTimestamp(payload.lastRunAt)
        ? { lastRunAt: optionalRosterSyncJobTimestamp(payload.lastRunAt) }
        : {}),
      ...(lastRunStatus ? { lastRunStatus } : {}),
      mode: storedRosterSyncMode(payload.mode),
      ...(optionalRosterSyncJobTimestamp(payload.nextRunAt)
        ? { nextRunAt: optionalRosterSyncJobTimestamp(payload.nextRunAt) }
        : {}),
      providerName: requiredRosterSyncJobText(payload.providerName, 100),
      samplePayload: storedRosterSyncPayload(payload.samplePayload),
      source: storedRosterSyncSource(payload.source),
      status,
      tenantId,
      updatedAt
    };

    dependencies.assertRosterSyncPayloadAllowed(job);

    return job;
  }

  async function generatedWorkerRosterSyncJobExternalKey(input: {
    source: WorkerRosterImportSource;
    tenantExternalKey: string;
  }): Promise<string> {
    const digest = await sha256Hex([
      input.tenantExternalKey,
      input.source,
      crypto.randomUUID()
    ].join(":"));

    return `sync_${input.source}_${digest.slice(0, 32)}`;
  }

  async function buildWorkerRosterSyncJob(input: {
    existingJob?: WorkerRosterSyncJob;
    now: Date;
    requestBody: WorkerRosterSyncJobInput;
    tenantExternalKey: string;
  }): Promise<WorkerRosterSyncJob> {
    const enabled = input.requestBody.enabled;
    const frequency = input.requestBody.frequency;
    const nextRunAt = enabled
      ? input.requestBody.nextRunAt ?? dependencies.nextWorkerRosterSyncRunAt(frequency, input.now)
      : undefined;

    return {
      enabled,
      frequency,
      id: input.existingJob?.id ??
        input.requestBody.id ??
        await generatedWorkerRosterSyncJobExternalKey({
          source: input.requestBody.source,
          tenantExternalKey: input.tenantExternalKey
        }),
      ...(input.existingJob?.lastRunAt ? { lastRunAt: input.existingJob.lastRunAt } : {}),
      ...(input.existingJob?.lastRunStatus ? { lastRunStatus: input.existingJob.lastRunStatus } : {}),
      mode: input.requestBody.mode,
      ...(nextRunAt ? { nextRunAt } : {}),
      providerName: input.requestBody.providerName.trim(),
      samplePayload: input.requestBody.samplePayload,
      source: input.requestBody.source,
      status: enabled ? "scheduled" : "paused",
      tenantId: input.tenantExternalKey,
      updatedAt: input.now.toISOString()
    };
  }

  function workerRosterSyncJobRecordWrite(input: {
    job: WorkerRosterSyncJob;
    occurredAt: string;
  }): WorkerOperationalRecordWrite {
    return {
      externalKey: input.job.id,
      occurredAt: input.occurredAt,
      orderIndex: 0,
      payload: { ...input.job },
      recordType: "roster_sync_job",
      relatedEntityId: input.job.id,
      relatedEntityType: "roster_sync",
      severity: input.job.status === "needs_attention" ? "warning" : null,
      status: input.job.status,
      title: input.job.providerName
    };
  }

  function rosterSyncJobAuditMetadata(
    job: WorkerRosterSyncJob
  ): Record<string, string | number | boolean | null> {
    return {
      enabled: job.enabled,
      frequency: job.frequency,
      mode: job.mode,
      providerName: job.providerName,
      source: job.source
    };
  }

  type WorkerRosterOrganizationUnit = {
    externalKey: string;
    name: string;
    status: string;
    type: string;
    uuid: string;
  };

  type WorkerRosterCurrentTeacher = {
    email: string;
    externalKey: string;
    name: string;
    organizationUnitExternalKey?: string;
    organizationUnitUuid?: string;
    roles: WorkerRosterImportRole[];
    status: string;
    uuid: string;
  };

  type WorkerRosterCurrentClassroom = {
    externalKey: string;
    name: string;
    organizationUnitExternalKey?: string;
    organizationUnitUuid?: string;
    status: string;
    studentCount: number;
    subjectFocus: string[];
    teacherExternalKey?: string;
    teacherUuid?: string;
    uuid: string;
  };

  type WorkerRosterCurrentStudent = {
    classroomId?: string;
    externalKey: string;
    name: string;
    organizationUnitExternalKey?: string;
    organizationUnitUuid?: string;
    status: string;
    uuid: string;
  };

  type WorkerRosterImportedTeacher = {
    email: string;
    externalKey: string;
    name: string;
    organizationUnitExternalKey?: string;
    organizationUnitUuid?: string;
    roles: WorkerRosterImportRole[];
    uuid: string;
  };

  type WorkerRosterImportedClassroom = {
    externalKey: string;
    gradeLevel: string;
    name: string;
    organizationUnitExternalKey?: string;
    organizationUnitUuid?: string;
    studentCount: number;
    subjectFocus: string[];
    teacherExternalKey: string;
    teacherUuid: string;
    uuid: string;
  };

  type WorkerRosterImportedStudent = {
    activeAssignments: number;
    classroomExternalKey: string;
    classroomUuid: string;
    externalKey: string;
    gradeLevel: string;
    name: string;
    organizationUnitExternalKey?: string;
    organizationUnitUuid?: string;
    uuid: string;
  };

  type WorkerRosterSyncJobRunPrepared = {
    activeAssignmentCounts: Map<string, number>;
    classroomsToCreate: WorkerRosterImportedClassroom[];
    importRun: WorkerRosterImportRun;
    issueQueueItems: WorkerRosterImportIssueQueueItem[];
    notification?: WorkerAdminNotification;
    studentsToCreate: WorkerRosterImportedStudent[];
    syncRun: WorkerRosterSyncRun;
    teachersToCreate: WorkerRosterImportedTeacher[];
    updatedJob: WorkerRosterSyncJob;
  };

  function workerRosterAuthorityText(value: unknown, code: string, maxLength = 240): string {
    const candidate = nonEmptyString(value);

    if (!candidate || candidate.length > maxLength) {
      throw dependencies.createAuthorizationError(409, code);
    }

    return candidate;
  }

  function workerRosterOptionalAuthorityText(
    value: unknown,
    code: string,
    maxLength = 240
  ): string | undefined {
    const candidate = nonEmptyString(value);

    if (!candidate) {
      return undefined;
    }

    if (candidate.length > maxLength) {
      throw dependencies.createAuthorizationError(409, code);
    }

    return candidate;
  }

  function workerRosterOrganizationUnitFromRow(row: QueryResultRow): WorkerRosterOrganizationUnit {
    return {
      externalKey: workerRosterAuthorityText(
        row.organization_unit_external_key,
        "roster_organization_unit_external_key_invalid",
        160
      ),
      name: workerRosterAuthorityText(row.name, "roster_organization_unit_name_invalid", 160),
      status: workerRosterAuthorityText(row.status, "roster_organization_unit_status_invalid", 80),
      type: workerRosterAuthorityText(row.type, "roster_organization_unit_type_invalid", 80),
      uuid: workerRosterAuthorityText(row.organization_unit_uuid, "roster_organization_unit_uuid_invalid", 80)
    };
  }

  function workerRosterCurrentTeacherFromRow(row: QueryResultRow): WorkerRosterCurrentTeacher {
    const email = workerRosterAuthorityText(row.email, "roster_teacher_email_invalid", 180)
      .toLowerCase();

    if (!email.includes("@")) {
      throw dependencies.createAuthorizationError(409, "roster_teacher_email_invalid");
    }

    return {
      email,
      externalKey: workerRosterAuthorityText(row.user_external_key, "roster_teacher_external_key_invalid", 160),
      name: workerRosterAuthorityText(row.name, "roster_teacher_name_invalid", 160),
      ...(workerRosterOptionalAuthorityText(row.organization_unit_external_key, "roster_teacher_org_invalid", 160)
        ? {
            organizationUnitExternalKey: workerRosterOptionalAuthorityText(
              row.organization_unit_external_key,
              "roster_teacher_org_invalid",
              160
            )
          }
        : {}),
      ...(workerRosterOptionalAuthorityText(row.organization_unit_uuid, "roster_teacher_org_uuid_invalid", 80)
        ? {
            organizationUnitUuid: workerRosterOptionalAuthorityText(
              row.organization_unit_uuid,
              "roster_teacher_org_uuid_invalid",
              80
            )
          }
        : {}),
      roles: stringArray(row.roles)
        .filter((role): role is WorkerRosterImportRole =>
          rosterSyncImportRoles.has(role as WorkerRosterImportRole)
        ),
      status: workerRosterAuthorityText(row.status, "roster_teacher_status_invalid", 80),
      uuid: workerRosterAuthorityText(row.user_uuid, "roster_teacher_uuid_invalid", 80)
    };
  }

  function workerRosterCurrentClassroomFromRow(row: QueryResultRow): WorkerRosterCurrentClassroom {
    return {
      externalKey: workerRosterAuthorityText(row.classroom_external_key, "roster_classroom_external_key_invalid", 160),
      name: workerRosterAuthorityText(row.name, "roster_classroom_name_invalid", 160),
      ...(workerRosterOptionalAuthorityText(row.organization_unit_external_key, "roster_classroom_org_invalid", 160)
        ? {
            organizationUnitExternalKey: workerRosterOptionalAuthorityText(
              row.organization_unit_external_key,
              "roster_classroom_org_invalid",
              160
            )
          }
        : {}),
      ...(workerRosterOptionalAuthorityText(row.organization_unit_uuid, "roster_classroom_org_uuid_invalid", 80)
        ? {
            organizationUnitUuid: workerRosterOptionalAuthorityText(
              row.organization_unit_uuid,
              "roster_classroom_org_uuid_invalid",
              80
            )
          }
        : {}),
      status: workerRosterAuthorityText(row.status, "roster_classroom_status_invalid", 80),
      studentCount: dependencies.requiredNonNegativeInteger(row.student_count, "roster_classroom_student_count"),
      subjectFocus: stringArray(row.subject_focus),
      ...(workerRosterOptionalAuthorityText(row.teacher_external_key, "roster_classroom_teacher_invalid", 160)
        ? {
            teacherExternalKey: workerRosterOptionalAuthorityText(
              row.teacher_external_key,
              "roster_classroom_teacher_invalid",
              160
            )
          }
        : {}),
      ...(workerRosterOptionalAuthorityText(row.teacher_user_uuid, "roster_classroom_teacher_uuid_invalid", 80)
        ? {
            teacherUuid: workerRosterOptionalAuthorityText(
              row.teacher_user_uuid,
              "roster_classroom_teacher_uuid_invalid",
              80
            )
          }
        : {}),
      uuid: workerRosterAuthorityText(row.classroom_uuid, "roster_classroom_uuid_invalid", 80)
    };
  }

  function workerRosterCurrentStudentFromRow(row: QueryResultRow): WorkerRosterCurrentStudent {
    const metadata = isRecord(row.metadata) ? row.metadata : {};

    return {
      classroomId: workerRosterOptionalAuthorityText(
        metadata.classroomId,
        "roster_student_classroom_invalid",
        160
      ),
      externalKey: workerRosterAuthorityText(row.user_external_key, "roster_student_external_key_invalid", 160),
      name: workerRosterAuthorityText(row.name, "roster_student_name_invalid", 160),
      ...(workerRosterOptionalAuthorityText(row.organization_unit_external_key, "roster_student_org_invalid", 160)
        ? {
            organizationUnitExternalKey: workerRosterOptionalAuthorityText(
              row.organization_unit_external_key,
              "roster_student_org_invalid",
              160
            )
          }
        : {}),
      ...(workerRosterOptionalAuthorityText(row.organization_unit_uuid, "roster_student_org_uuid_invalid", 80)
        ? {
            organizationUnitUuid: workerRosterOptionalAuthorityText(
              row.organization_unit_uuid,
              "roster_student_org_uuid_invalid",
              80
            )
          }
        : {}),
      status: workerRosterAuthorityText(row.status, "roster_student_status_invalid", 80),
      uuid: workerRosterAuthorityText(row.user_uuid, "roster_student_uuid_invalid", 80)
    };
  }

  function workerRosterImportIssue(input: {
    field?: string;
    level: WorkerRosterImportIssueLevel;
    message: string;
    rowIndex: number;
    rowType: WorkerRosterImportIssueRowType;
  }): WorkerRosterImportIssue {
    return {
      ...(input.field ? { field: input.field } : {}),
      level: input.level,
      message: input.message,
      rowIndex: input.rowIndex,
      rowType: input.rowType
    };
  }

  function workerRosterNormalizeStaffRoles(
    roles: WorkerRosterImportRole[] | undefined
  ): WorkerRosterImportRole[] {
    const candidateRoles: WorkerRosterImportRole[] = roles?.length ? roles : ["teacher"];
    const normalized = Array.from(new Set(candidateRoles.filter((role) => role !== "student")));

    if (!normalized.length) {
      throw new Error("At least one staff role is required.");
    }

    if (normalized.includes("owner")) {
      throw new Error("Owner role can only belong to the tenant owner.");
    }

    return normalized;
  }

  function workerRosterNameKey(name: string): string {
    return name.trim().toLowerCase();
  }

  function workerRosterDefaultOrganizationUnit(
    organizationUnits: WorkerRosterOrganizationUnit[]
  ): WorkerRosterOrganizationUnit | undefined {
    return (
      organizationUnits.find((unit) => unit.type === "school" && unit.status !== "archived") ??
      organizationUnits.find((unit) => unit.status !== "archived")
    );
  }

  function resolveWorkerRosterOrganizationUnit(input: {
    fallbackExternalKey?: string;
    organizationUnitsByExternalKey: Map<string, WorkerRosterOrganizationUnit>;
    requestedExternalKey?: string;
  }): WorkerRosterOrganizationUnit | undefined {
    const requested = input.requestedExternalKey?.trim() || input.fallbackExternalKey?.trim();

    if (requested) {
      const organizationUnit = input.organizationUnitsByExternalKey.get(requested);

      if (!organizationUnit || organizationUnit.status === "archived") {
        return undefined;
      }

      return organizationUnit;
    }

    return workerRosterDefaultOrganizationUnit([...input.organizationUnitsByExternalKey.values()]);
  }

  async function workerRosterImportPayloadHash(input: {
    job: WorkerRosterSyncJob;
  }): Promise<string> {
    return `sha256:${await sha256Hex(dependencies.canonicalWorkerJson({
      classrooms: input.job.samplePayload.classrooms,
      mode: input.job.mode,
      source: input.job.source,
      students: input.job.samplePayload.students,
      teachers: input.job.samplePayload.teachers
    }))}`;
  }

  async function workerRosterDirectImportPayloadHash(
    input: WorkerRosterImportInput
  ): Promise<string> {
    return `sha256:${await sha256Hex(dependencies.canonicalWorkerJson({
      classrooms: input.classrooms,
      idempotencyKey: input.idempotencyKey,
      mode: input.mode,
      source: input.source,
      students: input.students,
      teachers: input.teachers
    }))}`;
  }

  function workerRosterPayloadHashMatches(input: {
    actual: string;
    expected: string;
  }): boolean {
    const actual = input.actual.trim();
    const expected = input.expected.trim();

    return actual === expected ||
      actual === expected.replace(/^sha256:/, "") ||
      `sha256:${actual}` === expected;
  }

  async function generatedWorkerRosterImportRunExternalKey(input: {
    jobId: string;
    now: Date;
    tenantExternalKey: string;
  }): Promise<string> {
    const digest = await sha256Hex([
      input.tenantExternalKey,
      input.jobId,
      input.now.toISOString(),
      crypto.randomUUID()
    ].join(":"));

    return `roster_import_${input.now.getTime()}_${digest.slice(0, 12)}`;
  }

  async function generatedWorkerRosterSyncRunExternalKey(input: {
    jobId: string;
    now: Date;
    tenantExternalKey: string;
  }): Promise<string> {
    const digest = await sha256Hex([
      input.tenantExternalKey,
      input.jobId,
      input.now.toISOString(),
      crypto.randomUUID()
    ].join(":"));

    return `roster_sync_run_${input.now.getTime()}_${digest.slice(0, 12)}`;
  }

  async function generatedWorkerRosterIssueExternalKey(input: {
    importRunId: string;
    index: number;
    tenantExternalKey: string;
  }): Promise<string> {
    const digest = await sha256Hex([
      input.tenantExternalKey,
      input.importRunId,
      input.index,
      crypto.randomUUID()
    ].join(":"));

    return `roster_issue_${digest.slice(0, 24)}`;
  }

  async function generatedWorkerRosterEntityExternalKey(input: {
    index: number;
    kind: "teacher" | "class" | "student";
    now: Date;
    tenantExternalKey: string;
  }): Promise<string> {
    const digest = await sha256Hex([
      input.tenantExternalKey,
      input.kind,
      input.index,
      input.now.toISOString(),
      crypto.randomUUID()
    ].join(":"));

    return `${input.kind}_${input.now.getTime()}_${digest.slice(0, 12)}`;
  }

  function workerRosterSyncJobAfterRun(input: {
    job: WorkerRosterSyncJob;
    now: Date;
    syncRun: WorkerRosterSyncRun;
  }): WorkerRosterSyncJob {
    return {
      ...input.job,
      lastRunAt: input.syncRun.completedAt,
      lastRunStatus: input.syncRun.status,
      nextRunAt: input.job.enabled && input.job.frequency !== "manual"
        ? dependencies.nextWorkerRosterSyncRunAt(input.job.frequency, new Date(input.syncRun.completedAt))
        : undefined,
      status: input.syncRun.status === "blocked" ? "needs_attention" : "scheduled",
      updatedAt: input.now.toISOString()
    };
  }

  function workerRosterImportRunRecordWrite(input: {
    importRun: WorkerRosterImportRun;
    occurredAt: string;
  }): WorkerOperationalRecordWrite {
    return {
      externalKey: input.importRun.id,
      occurredAt: input.occurredAt,
      orderIndex: 0,
      payload: { ...input.importRun },
      recordType: "roster_import_run",
      relatedEntityId: input.importRun.id,
      relatedEntityType: "roster_import",
      severity: input.importRun.status === "blocked" ? "warning" : null,
      status: input.importRun.status,
      title: "Roster import"
    };
  }

  function workerRosterSyncRunRecordWrite(input: {
    syncRun: WorkerRosterSyncRun;
    occurredAt: string;
  }): WorkerOperationalRecordWrite {
    return {
      externalKey: input.syncRun.id,
      occurredAt: input.occurredAt,
      orderIndex: 0,
      payload: { ...input.syncRun },
      recordType: "roster_sync_run",
      relatedEntityId: input.syncRun.jobId,
      relatedEntityType: "roster_sync",
      severity: input.syncRun.status === "blocked" || input.syncRun.status === "failed" ? "warning" : null,
      status: input.syncRun.status,
      title: input.syncRun.providerName
    };
  }

  function workerRosterImportAuditMetadata(
    importRun: WorkerRosterImportRun
  ): Record<string, string | number | boolean | null> {
    return {
      classroomsToCreate: importRun.summary.classroomsToCreate,
      conflicts: importRun.summary.conflicts,
      errors: importRun.summary.errors,
      idempotencyKey: importRun.idempotencyKey ?? null,
      mode: importRun.mode,
      payloadHash: importRun.payloadHash,
      source: importRun.source,
      status: importRun.status,
      studentsToCreate: importRun.summary.studentsToCreate,
      teachersToCreate: importRun.summary.teachersToCreate,
      warnings: importRun.summary.warnings
    };
  }

  function workerRosterSyncRunAuditMetadata(
    syncRun: WorkerRosterSyncRun
  ): Record<string, string | number | boolean | null> {
    return {
      errors: syncRun.summary.errors,
      importRunId: syncRun.importRunId,
      jobId: syncRun.jobId,
      providerName: syncRun.providerName,
      source: syncRun.source,
      status: syncRun.status,
      warnings: syncRun.summary.warnings
    };
  }

  function workerRosterNotificationForImportRun(input: {
    entityId?: string;
    entityType?: "roster_import" | "roster_sync";
    importRun: WorkerRosterImportRun;
    now: string;
    syncRunId?: string;
  }): WorkerAdminNotification | undefined {
    if (!input.importRun.summary.errors && !input.importRun.summary.warnings) {
      return undefined;
    }

    const hasErrors = input.importRun.summary.errors > 0;
    const entityType = input.entityType ?? "roster_sync";
    const entityId = input.entityId ?? input.syncRunId ?? input.importRun.id;
    const category = entityType === "roster_sync" ? "roster_sync" : "roster_import";

    return {
      category,
      createdAt: input.now,
      entityId,
      entityType,
      id: `notification_${category}_${entityId.replace(/[^a-zA-Z0-9_]/g, "_")}`.slice(0, 120),
      message: hasErrors
        ? `${input.importRun.summary.errors} error(s) blocked ${input.importRun.source.toUpperCase()} roster ${input.importRun.mode}.`
        : `${input.importRun.summary.warnings} warning(s) were found in ${input.importRun.source.toUpperCase()} roster ${input.importRun.mode}.`,
      severity: hasErrors ? "critical" : "warning",
      status: "unread",
      tenantId: input.importRun.tenantId,
      title: hasErrors ? "Roster import blocked" : "Roster import needs review"
    };
  }

  async function workerRosterIssueQueueItems(input: {
    importRun: WorkerRosterImportRun;
    now: string;
    tenantExternalKey: string;
  }): Promise<WorkerRosterImportIssueQueueItem[]> {
    return Promise.all(input.importRun.issues.map(async (issue, index) => ({
      createdAt: input.now,
      id: await generatedWorkerRosterIssueExternalKey({
        importRunId: input.importRun.id,
        index,
        tenantExternalKey: input.tenantExternalKey
      }),
      importRunId: input.importRun.id,
      issue,
      status: "open" as const,
      tenantId: input.importRun.tenantId
    })));
  }

  function assertWorkerRosterCapacity(input: {
    planUsage: WorkerPlanUsageSnapshot;
    studentsToCreate: WorkerRosterImportedStudent[];
    teachersToCreate: WorkerRosterImportedTeacher[];
  }): WorkerRosterImportIssue[] {
    const issues: WorkerRosterImportIssue[] = [];

    if (input.planUsage.teacherSeatsUsed + input.teachersToCreate.length > input.planUsage.teacherSeatLimit) {
      issues.push(workerRosterImportIssue({
        field: "seatLimit",
        level: "error",
        message: `Import would exceed tenant teacher seat limit (${input.planUsage.teacherSeatLimit}).`,
        rowIndex: -1,
        rowType: "teacher"
      }));
    }

    if (input.planUsage.studentsUsed + input.studentsToCreate.length > input.planUsage.studentLimit) {
      issues.push(workerRosterImportIssue({
        field: "studentLimit",
        level: "error",
        message: `Import would exceed tenant student limit (${input.planUsage.studentLimit}).`,
        rowIndex: -1,
        rowType: "student"
      }));
    }

    for (const usage of input.planUsage.organizationUsage) {
      const newTeacherCount = input.teachersToCreate.filter(
        (teacher) => teacher.organizationUnitExternalKey === usage.organizationUnitId
      ).length;
      const newStudentCount = input.studentsToCreate.filter(
        (student) => student.organizationUnitExternalKey === usage.organizationUnitId
      ).length;

      if (usage.teacherSeatsUsed + newTeacherCount > usage.teacherSeatLimit) {
        issues.push(workerRosterImportIssue({
          field: "organizationTeacherSeatLimit",
          level: "error",
          message: `Import would exceed teacher seat limit for ${usage.organizationUnitName}.`,
          rowIndex: -1,
          rowType: "teacher"
        }));
      }

      if (usage.studentsUsed + newStudentCount > usage.studentLimit) {
        issues.push(workerRosterImportIssue({
          field: "organizationStudentLimit",
          level: "error",
          message: `Import would exceed student limit for ${usage.organizationUnitName}.`,
          rowIndex: -1,
          rowType: "student"
        }));
      }
    }

    return issues;
  }

  async function workerRosterDirectImportJob(input: {
    now: Date;
    requestBody: WorkerRosterImportInput;
    tenantExternalKey: string;
  }): Promise<WorkerRosterSyncJob> {
    const digest = await sha256Hex([
      input.tenantExternalKey,
      input.requestBody.idempotencyKey ?? "",
      input.now.toISOString(),
      crypto.randomUUID()
    ].join(":"));

    return {
      enabled: true,
      frequency: "manual",
      id: `direct_roster_import_${digest.slice(0, 32)}`,
      mode: input.requestBody.mode,
      providerName: `${input.requestBody.source.toUpperCase()} roster import`,
      samplePayload: {
        classrooms: input.requestBody.classrooms,
        students: input.requestBody.students,
        teachers: input.requestBody.teachers
      },
      source: input.requestBody.source,
      status: "scheduled",
      tenantId: input.tenantExternalKey,
      updatedAt: input.now.toISOString()
    };
  }

  async function prepareWorkerRosterSyncJobRun(input: {
    activeAssignmentRows: QueryResultRow[];
    authority: WorkerSessionAuthority;
    classroomRows: QueryResultRow[];
    job: WorkerRosterSyncJob;
    now: Date;
    organizationUnitRows: QueryResultRow[];
    planUsage: WorkerPlanUsageSnapshot;
    staffRows: QueryResultRow[];
    studentRows: QueryResultRow[];
    tenantExternalKey: string;
  }): Promise<WorkerRosterSyncJobRunPrepared> {
    const nowIso = input.now.toISOString();
    const organizationUnits = input.organizationUnitRows.map(workerRosterOrganizationUnitFromRow);
    const organizationUnitsByExternalKey = new Map(
      organizationUnits.map((unit) => [unit.externalKey, unit])
    );
    const teachersByEmail = new Map<string, WorkerRosterCurrentTeacher>();
    const teachersByExternalKey = new Map<string, WorkerRosterCurrentTeacher>();
    const classroomsByName = new Map<string, WorkerRosterCurrentClassroom>();
    const classroomsByExternalKey = new Map<string, WorkerRosterCurrentClassroom>();
    const existingStudentKeys = new Set<string>();
    const activeAssignmentCounts = new Map<string, number>();

    for (const row of input.staffRows) {
      const teacher = workerRosterCurrentTeacherFromRow(row);
      teachersByEmail.set(teacher.email, teacher);
      teachersByExternalKey.set(teacher.externalKey, teacher);
    }

    for (const row of input.classroomRows) {
      const classroom = workerRosterCurrentClassroomFromRow(row);
      classroomsByName.set(workerRosterNameKey(classroom.name), classroom);
      classroomsByExternalKey.set(classroom.externalKey, classroom);
    }

    for (const row of input.studentRows) {
      const student = workerRosterCurrentStudentFromRow(row);
      if (student.classroomId) {
        existingStudentKeys.add(`${student.classroomId}:${workerRosterNameKey(student.name)}`);
      }
    }

    for (const row of input.activeAssignmentRows) {
      const classroomExternalKey = nonEmptyString(row.classroom_external_key);

      if (classroomExternalKey) {
        activeAssignmentCounts.set(
          classroomExternalKey,
          dependencies.requiredNonNegativeInteger(row.active_assignments, "roster_active_assignments")
        );
      }
    }

    const importedTeacherEmails = new Set<string>();
    const importedClassroomNames = new Set<string>();
    const importedStudentKeys = new Set<string>();
    const teachersToCreate: WorkerRosterImportedTeacher[] = [];
    const classroomsToCreate: WorkerRosterImportedClassroom[] = [];
    const studentsToCreate: WorkerRosterImportedStudent[] = [];
    const issues: WorkerRosterImportIssue[] = [];
    let teachersSkipped = 0;
    let classroomsSkipped = 0;
    let studentsSkipped = 0;

    for (const [index, row] of input.job.samplePayload.teachers.entries()) {
      const email = row.email.trim().toLowerCase();
      const name = row.name.trim();

      if (importedTeacherEmails.has(email)) {
        issues.push(workerRosterImportIssue({
          field: "email",
          level: "error",
          message: "Duplicate teacher email in import.",
          rowIndex: index,
          rowType: "teacher"
        }));
        teachersSkipped += 1;
        continue;
      }

      if (teachersByEmail.has(email)) {
        issues.push(workerRosterImportIssue({
          field: "email",
          level: "warning",
          message: "Teacher already exists and will be skipped.",
          rowIndex: index,
          rowType: "teacher"
        }));
        teachersSkipped += 1;
        continue;
      }

      let roles: WorkerRosterImportRole[];
      try {
        roles = workerRosterNormalizeStaffRoles(row.roles);
      } catch (error) {
        issues.push(workerRosterImportIssue({
          field: "roles",
          level: "error",
          message: error instanceof Error ? error.message : "Teacher role is invalid.",
          rowIndex: index,
          rowType: "teacher"
        }));
        teachersSkipped += 1;
        continue;
      }

      const organizationUnit = resolveWorkerRosterOrganizationUnit({
        organizationUnitsByExternalKey,
        requestedExternalKey: row.organizationUnitId
      });

      if (!organizationUnit) {
        issues.push(workerRosterImportIssue({
          field: "organizationUnitId",
          level: "error",
          message: "Organization unit is invalid.",
          rowIndex: index,
          rowType: "teacher"
        }));
        teachersSkipped += 1;
        continue;
      }

      const externalKey = await generatedWorkerRosterEntityExternalKey({
        index,
        kind: "teacher",
        now: input.now,
        tenantExternalKey: input.tenantExternalKey
      });
      const teacher: WorkerRosterImportedTeacher = {
        email,
        externalKey,
        name,
        organizationUnitExternalKey: organizationUnit.externalKey,
        organizationUnitUuid: organizationUnit.uuid,
        roles,
        uuid: await dependencies.tenantExternalKeyToUuid("enterprise_user", externalKey)
      };

      importedTeacherEmails.add(email);
      teachersByEmail.set(email, {
        ...teacher,
        status: "invited"
      });
      teachersByExternalKey.set(externalKey, {
        ...teacher,
        status: "invited"
      });
      teachersToCreate.push(teacher);
    }

    for (const [index, row] of input.job.samplePayload.classrooms.entries()) {
      const name = row.name.trim();
      const nameKey = workerRosterNameKey(name);

      if (importedClassroomNames.has(nameKey)) {
        issues.push(workerRosterImportIssue({
          field: "name",
          level: "error",
          message: "Duplicate classroom name in import.",
          rowIndex: index,
          rowType: "classroom"
        }));
        classroomsSkipped += 1;
        continue;
      }

      if (classroomsByName.has(nameKey)) {
        issues.push(workerRosterImportIssue({
          field: "name",
          level: "warning",
          message: "Classroom already exists and will be skipped.",
          rowIndex: index,
          rowType: "classroom"
        }));
        classroomsSkipped += 1;
        continue;
      }

      const teacher = row.teacherId
        ? teachersByExternalKey.get(row.teacherId)
        : row.teacherEmail
          ? teachersByEmail.get(row.teacherEmail.trim().toLowerCase())
          : undefined;

      if (!teacher) {
        issues.push(workerRosterImportIssue({
          field: "teacherEmail",
          level: "error",
          message: "Classroom teacher was not found.",
          rowIndex: index,
          rowType: "classroom"
        }));
        classroomsSkipped += 1;
        continue;
      }

      const organizationUnit = resolveWorkerRosterOrganizationUnit({
        fallbackExternalKey: teacher.organizationUnitExternalKey,
        organizationUnitsByExternalKey,
        requestedExternalKey: row.organizationUnitId
      });

      if (!organizationUnit) {
        issues.push(workerRosterImportIssue({
          field: "organizationUnitId",
          level: "error",
          message: "Organization unit is invalid.",
          rowIndex: index,
          rowType: "classroom"
        }));
        classroomsSkipped += 1;
        continue;
      }

      const externalKey = await generatedWorkerRosterEntityExternalKey({
        index,
        kind: "class",
        now: input.now,
        tenantExternalKey: input.tenantExternalKey
      });
      const classroom: WorkerRosterImportedClassroom = {
        externalKey,
        gradeLevel: row.gradeLevel.trim(),
        name,
        organizationUnitExternalKey: organizationUnit.externalKey,
        organizationUnitUuid: organizationUnit.uuid,
        studentCount: row.studentCount ?? 0,
        subjectFocus: [...row.subjectFocus],
        teacherExternalKey: teacher.externalKey,
        teacherUuid: teacher.uuid,
        uuid: await dependencies.tenantExternalKeyToUuid("enterprise_classroom", externalKey)
      };

      importedClassroomNames.add(nameKey);
      classroomsByName.set(nameKey, {
        ...classroom,
        status: "active"
      });
      classroomsByExternalKey.set(externalKey, {
        ...classroom,
        status: "active"
      });
      classroomsToCreate.push(classroom);
    }

    for (const [index, row] of input.job.samplePayload.students.entries()) {
      const name = row.name.trim();
      const classroom = row.classroomId
        ? classroomsByExternalKey.get(row.classroomId)
        : row.classroomName
          ? classroomsByName.get(workerRosterNameKey(row.classroomName))
          : undefined;

      if (!classroom) {
        issues.push(workerRosterImportIssue({
          field: "classroomName",
          level: "error",
          message: "Student classroom was not found.",
          rowIndex: index,
          rowType: "student"
        }));
        studentsSkipped += 1;
        continue;
      }

      const studentKey = `${classroom.externalKey}:${workerRosterNameKey(name)}`;

      if (existingStudentKeys.has(studentKey)) {
        issues.push(workerRosterImportIssue({
          field: "name",
          level: "warning",
          message: "Student already exists in this classroom and will be skipped.",
          rowIndex: index,
          rowType: "student"
        }));
        studentsSkipped += 1;
        continue;
      }

      if (importedStudentKeys.has(studentKey)) {
        issues.push(workerRosterImportIssue({
          field: "name",
          level: "error",
          message: "Duplicate student in import.",
          rowIndex: index,
          rowType: "student"
        }));
        studentsSkipped += 1;
        continue;
      }

      const organizationUnit = resolveWorkerRosterOrganizationUnit({
        fallbackExternalKey: classroom.organizationUnitExternalKey,
        organizationUnitsByExternalKey,
        requestedExternalKey: row.organizationUnitId
      });

      if (!organizationUnit) {
        issues.push(workerRosterImportIssue({
          field: "organizationUnitId",
          level: "error",
          message: "Organization unit is invalid.",
          rowIndex: index,
          rowType: "student"
        }));
        studentsSkipped += 1;
        continue;
      }

      const externalKey = await generatedWorkerRosterEntityExternalKey({
        index,
        kind: "student",
        now: input.now,
        tenantExternalKey: input.tenantExternalKey
      });

      importedStudentKeys.add(studentKey);
      studentsToCreate.push({
        activeAssignments: activeAssignmentCounts.get(classroom.externalKey) ?? 0,
        classroomExternalKey: classroom.externalKey,
        classroomUuid: classroom.uuid,
        externalKey,
        gradeLevel: row.gradeLevel.trim(),
        name,
        organizationUnitExternalKey: organizationUnit.externalKey,
        organizationUnitUuid: organizationUnit.uuid,
        uuid: await dependencies.tenantExternalKeyToUuid("enterprise_user", externalKey)
      });
    }

    issues.push(...assertWorkerRosterCapacity({
      planUsage: input.planUsage,
      studentsToCreate,
      teachersToCreate
    }));

    const summary: WorkerRosterImportSummary = {
      classroomsSkipped,
      classroomsToCreate: classroomsToCreate.length,
      conflicts: issues.filter((issue) => /already exists|duplicate/i.test(issue.message)).length,
      errors: issues.filter((issue) => issue.level === "error").length,
      studentsSkipped,
      studentsToCreate: studentsToCreate.length,
      teachersSkipped,
      teachersToCreate: teachersToCreate.length,
      warnings: issues.filter((issue) => issue.level === "warning").length
    };
    const importRunStatus: WorkerRosterImportRunStatus = summary.errors
      ? "blocked"
      : input.job.mode === "apply"
        ? "applied"
        : "validated";
    const importRunId = await generatedWorkerRosterImportRunExternalKey({
      jobId: input.job.id,
      now: input.now,
      tenantExternalKey: input.tenantExternalKey
    });
    const syncRunId = await generatedWorkerRosterSyncRunExternalKey({
      jobId: input.job.id,
      now: input.now,
      tenantExternalKey: input.tenantExternalKey
    });
    const importRun: WorkerRosterImportRun = {
      ...(importRunStatus === "applied" ? { appliedAt: nowIso } : {}),
      createdAt: nowIso,
      id: importRunId,
      issues,
      mode: input.job.mode,
      payloadHash: await workerRosterImportPayloadHash({ job: input.job }),
      requestedById: input.authority.userExternalKey,
      requestedByName: input.authority.userName,
      source: input.job.source,
      status: importRunStatus,
      summary,
      tenantId: input.tenantExternalKey
    };
    const syncRun: WorkerRosterSyncRun = {
      completedAt: nowIso,
      ...(importRunStatus === "blocked"
        ? { errorMessage: "Roster import validation blocked sync apply." }
        : {}),
      id: syncRunId,
      importRunId,
      issueCount: summary.errors + summary.warnings,
      jobId: input.job.id,
      mode: input.job.mode,
      providerName: input.job.providerName,
      source: input.job.source,
      startedAt: nowIso,
      status: importRunStatus === "blocked" ? "blocked" : "completed",
      summary,
      tenantId: input.tenantExternalKey
    };
    const updatedJob = workerRosterSyncJobAfterRun({
      job: input.job,
      now: input.now,
      syncRun
    });
    const notification = workerRosterNotificationForImportRun({
      importRun,
      now: nowIso,
      syncRunId
    });

    return {
      activeAssignmentCounts,
      classroomsToCreate,
      importRun,
      issueQueueItems: await workerRosterIssueQueueItems({
        importRun,
        now: nowIso,
        tenantExternalKey: input.tenantExternalKey
      }),
      ...(notification ? { notification } : {}),
      studentsToCreate,
      syncRun,
      teachersToCreate,
      updatedJob
    };
  }


  function applyWorkerAdminNotificationStatusUpdate(input: {
    notification: WorkerAdminNotification;
    now: string;
    status: WorkerAdminNotificationStatusInput["status"];
  }): WorkerAdminNotification {
    return {
      ...input.notification,
      ...(input.status === "read" ? { readAt: input.notification.readAt ?? input.now } : {}),
      ...(input.status === "resolved" ? { resolvedAt: input.now } : {}),
      status: input.status
    };
  }

  function adminNotificationAuditMetadata(
    notification: WorkerAdminNotification,
    status: WorkerAdminNotificationStatusInput["status"]
  ): Record<string, string | number | boolean | null> {
    return {
      category: notification.category,
      severity: notification.severity,
      status
    };
  }

  async function updateRosterImportIssueStatusInPostgres(input: {
    audience: string;
    config: Config;
    connectionString: string;
    createPostgresClient(connectionString: string): PostgresClientLike;
    issueId: string;
    now: Date;
    request: Request;
    requestBody: WorkerRosterImportIssueStatusInput;
    requestId: string;
    tenantExternalKey: string;
  }): Promise<WorkerRosterImportIssueQueueItem> {
    const sessionProof = dependencies.requiredSessionProof(input.request);
    const tenantUuid = await dependencies.tenantExternalKeyToUuid("enterprise_tenant", input.tenantExternalKey);

    return withWorkerPostgresTransaction({
      serviceName: dependencies.serviceName,
      clientEndError: "roster_import_issue_status_write_model_client_end_failed",
      connectionString: input.connectionString,
      createPostgresClient: input.createPostgresClient,
      rollbackError: "roster_import_issue_status_write_model_rollback_failed",
      run: async (client) => {
        await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenantUuid]);
        const authority = await dependencies.authorizeWorkerSessionForRoute({
          audience: input.audience,
          client,
          config: input.config,
          now: input.now,
          permission: "roster.manage",
          request: input.request,
          sessionProof,
          tenantExternalKey: input.tenantExternalKey,
          tenantUuid
        });

        const issueResult = await client.query(rosterImportIssueForStatusForUpdateSql, [
          tenantUuid,
          input.issueId
        ]);
        const existingIssue = issueResult.rows[0]
          ? await rosterImportIssueFromOperationalRow({
              row: issueResult.rows[0] as RosterImportIssueOperationalRow,
              tenantExternalKey: input.tenantExternalKey
            })
          : undefined;

        if (!existingIssue) {
          throw dependencies.createAuthorizationError(404, "roster_import_issue_not_found");
        }

        const occurredAt = input.now.toISOString();
        const issue = applyWorkerRosterImportIssueStatusUpdate({
          actorName: authority.userName,
          issue: existingIssue,
          now: occurredAt,
          request: input.requestBody
        });

        await dependencies.upsertOperationalRecord({
          client,
          record: workerRosterImportIssueRecordWrite({
            issue,
            occurredAt
          }),
          tenantUuid
        });
        await dependencies.appendAuditLogEntry({
          action: "roster.import_issue.updated",
          authority,
          client,
          createdAt: input.now,
          entityId: issue.id,
          entityType: "roster_import",
          metadata: rosterImportIssueAuditMetadata(input.requestBody),
          request: input.request,
          requestId: input.requestId,
          tenantExternalKey: input.tenantExternalKey,
          tenantUuid
        });

        return issue;
      }
    });
  }

  async function upsertRosterSyncJobInPostgres(input: {
    audience: string;
    config: Config;
    connectionString: string;
    createPostgresClient(connectionString: string): PostgresClientLike;
    now: Date;
    request: Request;
    requestBody: WorkerRosterSyncJobInput;
    requestId: string;
    tenantExternalKey: string;
  }): Promise<WorkerRosterSyncJob> {
    const sessionProof = dependencies.requiredSessionProof(input.request);
    const tenantUuid = await dependencies.tenantExternalKeyToUuid("enterprise_tenant", input.tenantExternalKey);

    return withWorkerPostgresTransaction({
      serviceName: dependencies.serviceName,
      clientEndError: "roster_sync_job_write_model_client_end_failed",
      connectionString: input.connectionString,
      createPostgresClient: input.createPostgresClient,
      rollbackError: "roster_sync_job_write_model_rollback_failed",
      run: async (client) => {
        await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenantUuid]);
        const authority = await dependencies.authorizeWorkerSessionForRoute({
          audience: input.audience,
          client,
          config: input.config,
          now: input.now,
          permission: "roster.manage",
          request: input.request,
          sessionProof,
          tenantExternalKey: input.tenantExternalKey,
          tenantUuid
        });

        const existingJobResult = input.requestBody.id
          ? await client.query(rosterSyncJobForUpdateSql, [
              tenantUuid,
              input.requestBody.id
            ])
          : { rows: [] };
        const existingJob = existingJobResult.rows[0]
          ? await rosterSyncJobFromOperationalRow({
              row: existingJobResult.rows[0] as RosterSyncJobOperationalRow,
              tenantExternalKey: input.tenantExternalKey
            })
          : undefined;

        if (input.requestBody.id && !existingJob) {
          throw dependencies.createAuthorizationError(404, "roster_sync_job_not_found");
        }

        const occurredAt = input.now.toISOString();
        const job = await buildWorkerRosterSyncJob({
          existingJob,
          now: input.now,
          requestBody: input.requestBody,
          tenantExternalKey: input.tenantExternalKey
        });

        await dependencies.upsertOperationalRecord({
          client,
          record: workerRosterSyncJobRecordWrite({
            job,
            occurredAt
          }),
          tenantUuid
        });
        await dependencies.appendAuditLogEntry({
          action: "roster.sync.scheduled",
          authority,
          client,
          createdAt: input.now,
          entityId: job.id,
          entityType: "roster_sync",
          metadata: rosterSyncJobAuditMetadata(job),
          request: input.request,
          requestId: input.requestId,
          tenantExternalKey: input.tenantExternalKey,
          tenantUuid
        });

        return job;
      }
    });
  }

  async function runRosterSyncJobInPostgres(input: {
    audience: string;
    config: Config;
    connectionString: string;
    createPostgresClient(connectionString: string): PostgresClientLike;
    jobId: string;
    now: Date;
    request: Request;
    requestId: string;
    tenantExternalKey: string;
  }): Promise<{
    importRun: WorkerRosterImportRun;
    syncRun: WorkerRosterSyncRun;
  }> {
    const sessionProof = dependencies.requiredSessionProof(input.request);
    const tenantUuid = await dependencies.tenantExternalKeyToUuid("enterprise_tenant", input.tenantExternalKey);

    return withWorkerPostgresTransaction({
      serviceName: dependencies.serviceName,
      beginStatement: "BEGIN ISOLATION LEVEL SERIALIZABLE",
      clientEndError: "roster_sync_job_run_write_model_client_end_failed",
      connectionString: input.connectionString,
      createPostgresClient: input.createPostgresClient,
      rollbackError: "roster_sync_job_run_write_model_rollback_failed",
      run: async (client) => {
        await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenantUuid]);
        const authority = await dependencies.authorizeWorkerSessionForRoute({
          audience: input.audience,
          client,
          config: input.config,
          now: input.now,
          permission: "roster.manage",
          request: input.request,
          sessionProof,
          tenantExternalKey: input.tenantExternalKey,
          tenantUuid
        });

        const existingJobResult = await client.query(rosterSyncJobForUpdateSql, [
          tenantUuid,
          input.jobId
        ]);
        const job = existingJobResult.rows[0]
          ? await rosterSyncJobFromOperationalRow({
              row: existingJobResult.rows[0] as RosterSyncJobOperationalRow,
              tenantExternalKey: input.tenantExternalKey
            })
          : undefined;

        if (!job) {
          throw dependencies.createAuthorizationError(404, "roster_sync_job_not_found");
        }

        if (!job.enabled || job.status === "paused") {
          throw dependencies.createAuthorizationError(409, "roster_sync_job_paused");
        }

        const organizationUnitResult = await client.query(rosterSyncJobRunOrganizationUnitsSql, [
          tenantUuid
        ]);
        const staffResult = await client.query(rosterSyncJobRunStaffSql, [tenantUuid]);
        const classroomResult = await client.query(rosterSyncJobRunClassroomsSql, [tenantUuid]);
        const studentResult = await client.query(rosterSyncJobRunStudentsSql, [tenantUuid]);
        const activeAssignmentResult = await client.query(rosterSyncJobRunActiveAssignmentsSql, [
          tenantUuid
        ]);
        const planUsageResult = await client.query(dependencies.usageReportPlanUsageSql, [tenantUuid]);

        if (!planUsageResult.rows[0]) {
          throw dependencies.createAuthorizationError(503, "plan_usage_authority_missing");
        }

        const prepared = await prepareWorkerRosterSyncJobRun({
          activeAssignmentRows: activeAssignmentResult.rows,
          authority,
          classroomRows: classroomResult.rows,
          job,
          now: input.now,
          organizationUnitRows: organizationUnitResult.rows,
          planUsage: await dependencies.planUsageFromRow(
            dependencies.usageOperationalRecordRowFromQueryRow(
              planUsageResult.rows[0],
              "plan_usage_snapshot"
            ),
            input.tenantExternalKey
          ),
          staffRows: staffResult.rows,
          studentRows: studentResult.rows,
          tenantExternalKey: input.tenantExternalKey
        });
        const occurredAt = input.now.toISOString();

        if (prepared.importRun.status === "applied") {
          for (const teacher of prepared.teachersToCreate) {
            const teacherMetadata = {
              importRunId: prepared.importRun.id,
              jobId: job.id,
              legacyId: teacher.externalKey,
              ...(teacher.organizationUnitExternalKey
                ? { organizationUnitId: teacher.organizationUnitExternalKey }
                : {}),
              source: "worker.roster_sync_import",
              syncRunId: prepared.syncRun.id
            };

            assertNoOutboxSecretFields(
              teacherMetadata,
              () => dependencies.createAuthorizationError(409, "roster_sync_teacher_metadata_invalid")
            );

            const teacherResult = await client.query(dependencies.teacherSeatUserInsertSql, [
              teacher.uuid,
              tenantUuid,
              teacher.organizationUnitUuid ?? null,
              teacher.externalKey,
              teacher.email,
              teacher.name,
              teacherMetadata,
              occurredAt
            ]);
            const insertedTeacher = teacherResult.rows[0];

            if (!insertedTeacher || insertedTeacher.external_key !== teacher.externalKey) {
              throw dependencies.createAuthorizationError(409, "roster_sync_teacher_not_persisted");
            }

            const insertRolesResult = await client.query(dependencies.userRolesInsertSql, [
              tenantUuid,
              teacher.uuid,
              authority.userUuid === teacher.uuid ? null : authority.userUuid,
              occurredAt,
              teacher.roles
            ]);
            const persistedRoles = insertRolesResult.rows.map(dependencies.userRoleFromRow);

            if (
              persistedRoles.length !== teacher.roles.length ||
              persistedRoles.some((role, index) => role !== teacher.roles[index])
            ) {
              throw dependencies.createAuthorizationError(409, "roster_sync_teacher_roles_not_persisted");
            }
          }

          for (const classroom of prepared.classroomsToCreate) {
            const classroomMetadata = {
              importRunId: prepared.importRun.id,
              jobId: job.id,
              legacyId: classroom.externalKey,
              ...(classroom.organizationUnitExternalKey
                ? { organizationUnitId: classroom.organizationUnitExternalKey }
                : {}),
              source: "worker.roster_sync_import",
              syncRunId: prepared.syncRun.id,
              teacherId: classroom.teacherExternalKey
            };

            assertNoOutboxSecretFields(
              classroomMetadata,
              () => dependencies.createAuthorizationError(409, "roster_sync_classroom_metadata_invalid")
            );

            const insertClassroomResult = await client.query(dependencies.classroomCreateInsertSql, [
              classroom.uuid,
              tenantUuid,
              classroom.organizationUnitUuid ?? null,
              classroom.teacherUuid,
              classroom.externalKey,
              classroom.name,
              classroom.gradeLevel,
              classroom.studentCount,
              classroom.subjectFocus,
              classroomMetadata,
              occurredAt
            ]);
            const insertedClassroom = insertClassroomResult.rows[0];

            if (
              !insertedClassroom ||
              insertedClassroom.external_key !== classroom.externalKey ||
              dependencies.requiredNonNegativeInteger(
                insertedClassroom.student_count,
                "roster_sync_classroom_student_count"
              ) !== classroom.studentCount
            ) {
              throw dependencies.createAuthorizationError(409, "roster_sync_classroom_not_persisted");
            }
          }

          for (const student of prepared.studentsToCreate) {
            const studentMetadata = {
              activeAssignments: student.activeAssignments,
              classroomId: student.classroomExternalKey,
              gradeLevel: student.gradeLevel,
              importRunId: prepared.importRun.id,
              jobId: job.id,
              legacyId: student.externalKey,
              ...(student.organizationUnitExternalKey
                ? { organizationUnitId: student.organizationUnitExternalKey }
                : {}),
              source: "worker.roster_sync_import",
              syncRunId: prepared.syncRun.id
            };

            assertNoOutboxSecretFields(
              studentMetadata,
              () => dependencies.createAuthorizationError(409, "roster_sync_student_metadata_invalid")
            );

            const studentResult = await client.query(dependencies.studentUserInsertSql, [
              student.uuid,
              tenantUuid,
              student.organizationUnitUuid ?? null,
              student.externalKey,
              student.name,
              studentMetadata,
              occurredAt
            ]);
            const insertedStudent = studentResult.rows[0];

            if (!insertedStudent || insertedStudent.external_key !== student.externalKey) {
              throw dependencies.createAuthorizationError(409, "roster_sync_student_not_persisted");
            }

            const insertRolesResult = await client.query(dependencies.userRolesInsertSql, [
              tenantUuid,
              student.uuid,
              authority.userUuid === student.uuid ? null : authority.userUuid,
              occurredAt,
              ["student"]
            ]);
            const persistedRoles = insertRolesResult.rows.map(dependencies.userRoleFromRow);

            if (persistedRoles.length !== 1 || persistedRoles[0] !== "student") {
              throw dependencies.createAuthorizationError(409, "roster_sync_student_role_not_persisted");
            }

            const classroomUpdateResult = await client.query(dependencies.studentClassroomCountUpdateSql, [
              tenantUuid,
              student.classroomUuid,
              occurredAt
            ]);
            const updatedClassroom = classroomUpdateResult.rows[0];

            if (!updatedClassroom || updatedClassroom.external_key !== student.classroomExternalKey) {
              throw dependencies.createAuthorizationError(409, "roster_sync_student_classroom_not_persisted");
            }
          }
        }

        await dependencies.upsertOperationalRecord({
          client,
          record: workerRosterImportRunRecordWrite({
            importRun: prepared.importRun,
            occurredAt
          }),
          tenantUuid
        });
        await dependencies.upsertOperationalRecord({
          client,
          record: workerRosterSyncRunRecordWrite({
            syncRun: prepared.syncRun,
            occurredAt
          }),
          tenantUuid
        });
        await dependencies.upsertOperationalRecord({
          client,
          record: workerRosterSyncJobRecordWrite({
            job: prepared.updatedJob,
            occurredAt
          }),
          tenantUuid
        });

        for (const issue of prepared.issueQueueItems) {
          await dependencies.upsertOperationalRecord({
            client,
            record: workerRosterImportIssueRecordWrite({
              issue,
              occurredAt
            }),
            tenantUuid
          });
        }

        if (prepared.notification) {
          await dependencies.upsertOperationalRecord({
            client,
            record: dependencies.workerAdminNotificationRecordWrite({
              notification: prepared.notification,
              occurredAt
            }),
            tenantUuid
          });
        }

        await dependencies.appendAuditLogEntry({
          action: prepared.importRun.status === "applied"
            ? "roster.import.applied"
            : prepared.importRun.status === "blocked"
              ? "roster.import.blocked"
              : "roster.import.validated",
          authority,
          client,
          createdAt: input.now,
          entityId: prepared.importRun.id,
          entityType: "roster_import",
          metadata: workerRosterImportAuditMetadata(prepared.importRun),
          request: input.request,
          requestId: input.requestId,
          tenantExternalKey: input.tenantExternalKey,
          tenantUuid
        });
        await dependencies.appendAuditLogEntry({
          action: "roster.sync.run",
          authority,
          client,
          createdAt: input.now,
          entityId: prepared.syncRun.id,
          entityType: "roster_sync",
          metadata: workerRosterSyncRunAuditMetadata(prepared.syncRun),
          request: input.request,
          requestId: input.requestId,
          tenantExternalKey: input.tenantExternalKey,
          tenantUuid
        });

        return {
          importRun: prepared.importRun,
          syncRun: prepared.syncRun
        };
      }
    });
  }

  async function writeWorkerRosterImportedEntities(input: {
    authority: WorkerSessionAuthority;
    client: PostgresClientLike;
    classroomsToCreate: WorkerRosterImportedClassroom[];
    importRun: WorkerRosterImportRun;
    metadataSource: string;
    now: string;
    studentsToCreate: WorkerRosterImportedStudent[];
    teachersToCreate: WorkerRosterImportedTeacher[];
    tenantUuid: string;
  }): Promise<void> {
    for (const teacher of input.teachersToCreate) {
      const teacherMetadata = {
        importRunId: input.importRun.id,
        legacyId: teacher.externalKey,
        ...(teacher.organizationUnitExternalKey
          ? { organizationUnitId: teacher.organizationUnitExternalKey }
          : {}),
        source: input.metadataSource
      };

      assertNoOutboxSecretFields(
        teacherMetadata,
        () => dependencies.createAuthorizationError(409, "roster_import_teacher_metadata_invalid")
      );

      const teacherResult = await input.client.query(dependencies.teacherSeatUserInsertSql, [
        teacher.uuid,
        input.tenantUuid,
        teacher.organizationUnitUuid ?? null,
        teacher.externalKey,
        teacher.email,
        teacher.name,
        teacherMetadata,
        input.now
      ]);
      const insertedTeacher = teacherResult.rows[0];

      if (!insertedTeacher || insertedTeacher.external_key !== teacher.externalKey) {
        throw dependencies.createAuthorizationError(409, "roster_import_teacher_not_persisted");
      }

      const insertRolesResult = await input.client.query(dependencies.userRolesInsertSql, [
        input.tenantUuid,
        teacher.uuid,
        input.authority.userUuid === teacher.uuid ? null : input.authority.userUuid,
        input.now,
        teacher.roles
      ]);
      const persistedRoles = insertRolesResult.rows.map(dependencies.userRoleFromRow);

      if (
        persistedRoles.length !== teacher.roles.length ||
        persistedRoles.some((role, index) => role !== teacher.roles[index])
      ) {
        throw dependencies.createAuthorizationError(409, "roster_import_teacher_roles_not_persisted");
      }
    }

    for (const classroom of input.classroomsToCreate) {
      const classroomMetadata = {
        importRunId: input.importRun.id,
        legacyId: classroom.externalKey,
        ...(classroom.organizationUnitExternalKey
          ? { organizationUnitId: classroom.organizationUnitExternalKey }
          : {}),
        source: input.metadataSource,
        teacherId: classroom.teacherExternalKey
      };

      assertNoOutboxSecretFields(
        classroomMetadata,
        () => dependencies.createAuthorizationError(409, "roster_import_classroom_metadata_invalid")
      );

      const insertClassroomResult = await input.client.query(dependencies.classroomCreateInsertSql, [
        classroom.uuid,
        input.tenantUuid,
        classroom.organizationUnitUuid ?? null,
        classroom.teacherUuid,
        classroom.externalKey,
        classroom.name,
        classroom.gradeLevel,
        classroom.studentCount,
        classroom.subjectFocus,
        classroomMetadata,
        input.now
      ]);
      const insertedClassroom = insertClassroomResult.rows[0];

      if (
        !insertedClassroom ||
        insertedClassroom.external_key !== classroom.externalKey ||
        dependencies.requiredNonNegativeInteger(
          insertedClassroom.student_count,
          "roster_import_classroom_student_count"
        ) !== classroom.studentCount
      ) {
        throw dependencies.createAuthorizationError(409, "roster_import_classroom_not_persisted");
      }
    }

    for (const student of input.studentsToCreate) {
      const studentMetadata = {
        activeAssignments: student.activeAssignments,
        classroomId: student.classroomExternalKey,
        gradeLevel: student.gradeLevel,
        importRunId: input.importRun.id,
        legacyId: student.externalKey,
        ...(student.organizationUnitExternalKey
          ? { organizationUnitId: student.organizationUnitExternalKey }
          : {}),
        source: input.metadataSource
      };

      assertNoOutboxSecretFields(
        studentMetadata,
        () => dependencies.createAuthorizationError(409, "roster_import_student_metadata_invalid")
      );

      const studentResult = await input.client.query(dependencies.studentUserInsertSql, [
        student.uuid,
        input.tenantUuid,
        student.organizationUnitUuid ?? null,
        student.externalKey,
        student.name,
        studentMetadata,
        input.now
      ]);
      const insertedStudent = studentResult.rows[0];

      if (!insertedStudent || insertedStudent.external_key !== student.externalKey) {
        throw dependencies.createAuthorizationError(409, "roster_import_student_not_persisted");
      }

      const insertRolesResult = await input.client.query(dependencies.userRolesInsertSql, [
        input.tenantUuid,
        student.uuid,
        input.authority.userUuid === student.uuid ? null : input.authority.userUuid,
        input.now,
        ["student"]
      ]);
      const persistedRoles = insertRolesResult.rows.map(dependencies.userRoleFromRow);

      if (persistedRoles.length !== 1 || persistedRoles[0] !== "student") {
        throw dependencies.createAuthorizationError(409, "roster_import_student_role_not_persisted");
      }

      const classroomUpdateResult = await input.client.query(dependencies.studentClassroomCountUpdateSql, [
        input.tenantUuid,
        student.classroomUuid,
        input.now
      ]);
      const updatedClassroom = classroomUpdateResult.rows[0];

      if (!updatedClassroom || updatedClassroom.external_key !== student.classroomExternalKey) {
        throw dependencies.createAuthorizationError(409, "roster_import_student_classroom_not_persisted");
      }
    }
  }

  async function runRosterImportInPostgres(input: {
    audience: string;
    config: Config;
    connectionString: string;
    createPostgresClient(connectionString: string): PostgresClientLike;
    now: Date;
    request: Request;
    requestBody: WorkerRosterImportInput;
    requestId: string;
    tenantExternalKey: string;
  }): Promise<WorkerRosterImportRun> {
    const sessionProof = dependencies.requiredSessionProof(input.request);
    const tenantUuid = await dependencies.tenantExternalKeyToUuid("enterprise_tenant", input.tenantExternalKey);

    return withWorkerPostgresTransaction({
      serviceName: dependencies.serviceName,
      beginStatement: "BEGIN ISOLATION LEVEL SERIALIZABLE",
      clientEndError: "roster_import_write_model_client_end_failed",
      connectionString: input.connectionString,
      createPostgresClient: input.createPostgresClient,
      rollbackError: "roster_import_write_model_rollback_failed",
      run: async (client) => {
        await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenantUuid]);
        const authority = await dependencies.authorizeWorkerSessionForRoute({
          audience: input.audience,
          client,
          config: input.config,
          now: input.now,
          permission: "roster.manage",
          request: input.request,
          sessionProof,
          tenantExternalKey: input.tenantExternalKey,
          tenantUuid
        });

        const payloadHash = await workerRosterDirectImportPayloadHash(input.requestBody);
        const occurredAt = input.now.toISOString();

        if (input.requestBody.idempotencyKey) {
          const replayResult = await client.query(rosterImportRunForIdempotencyForUpdateSql, [
            tenantUuid,
            input.requestBody.idempotencyKey
          ]);
          const existingRun = replayResult.rows[0]
            ? await rosterImportRunFromOperationalRow({
                row: replayResult.rows[0] as RosterImportRunOperationalRow,
                tenantExternalKey: input.tenantExternalKey
              })
            : undefined;

          if (existingRun) {
            if (!workerRosterPayloadHashMatches({ actual: existingRun.payloadHash, expected: payloadHash })) {
              throw dependencies.createAuthorizationError(
                409,
                "roster_import_idempotency_key_conflict"
              );
            }

            const replayRun: WorkerRosterImportRun = {
              ...existingRun,
              idempotentReplayOf: existingRun.id
            };

            await dependencies.appendAuditLogEntry({
              action: "roster.import.idempotent_replay",
              authority,
              client,
              createdAt: input.now,
              entityId: existingRun.id,
              entityType: "roster_import",
              metadata: {
                idempotencyKey: input.requestBody.idempotencyKey,
                payloadHash,
                replayedImportRunId: existingRun.id,
                status: existingRun.status
              },
              request: input.request,
              requestId: input.requestId,
              tenantExternalKey: input.tenantExternalKey,
              tenantUuid
            });

            return replayRun;
          }
        }

        const organizationUnitResult = await client.query(rosterSyncJobRunOrganizationUnitsSql, [
          tenantUuid
        ]);
        const staffResult = await client.query(rosterSyncJobRunStaffSql, [tenantUuid]);
        const classroomResult = await client.query(rosterSyncJobRunClassroomsSql, [tenantUuid]);
        const studentResult = await client.query(rosterSyncJobRunStudentsSql, [tenantUuid]);
        const activeAssignmentResult = await client.query(rosterSyncJobRunActiveAssignmentsSql, [
          tenantUuid
        ]);
        const planUsageResult = await client.query(dependencies.usageReportPlanUsageSql, [tenantUuid]);

        if (!planUsageResult.rows[0]) {
          throw dependencies.createAuthorizationError(503, "plan_usage_authority_missing");
        }

        const job = await workerRosterDirectImportJob({
          now: input.now,
          requestBody: input.requestBody,
          tenantExternalKey: input.tenantExternalKey
        });
        const prepared = await prepareWorkerRosterSyncJobRun({
          activeAssignmentRows: activeAssignmentResult.rows,
          authority,
          classroomRows: classroomResult.rows,
          job,
          now: input.now,
          organizationUnitRows: organizationUnitResult.rows,
          planUsage: await dependencies.planUsageFromRow(
            dependencies.usageOperationalRecordRowFromQueryRow(
              planUsageResult.rows[0],
              "plan_usage_snapshot"
            ),
            input.tenantExternalKey
          ),
          staffRows: staffResult.rows,
          studentRows: studentResult.rows,
          tenantExternalKey: input.tenantExternalKey
        });
        const importRun: WorkerRosterImportRun = {
          ...prepared.importRun,
          ...(input.requestBody.idempotencyKey
            ? { idempotencyKey: input.requestBody.idempotencyKey }
            : {}),
          payloadHash
        };
        const notification = workerRosterNotificationForImportRun({
          entityId: importRun.id,
          entityType: "roster_import",
          importRun,
          now: occurredAt
        });

        if (importRun.status === "applied") {
          await writeWorkerRosterImportedEntities({
            authority,
            client,
            classroomsToCreate: prepared.classroomsToCreate,
            importRun,
            metadataSource: "worker.roster_import",
            now: occurredAt,
            studentsToCreate: prepared.studentsToCreate,
            teachersToCreate: prepared.teachersToCreate,
            tenantUuid
          });
        }

        await dependencies.upsertOperationalRecord({
          client,
          record: workerRosterImportRunRecordWrite({
            importRun,
            occurredAt
          }),
          tenantUuid
        });

        for (const issue of prepared.issueQueueItems) {
          await dependencies.upsertOperationalRecord({
            client,
            record: workerRosterImportIssueRecordWrite({
              issue,
              occurredAt
            }),
            tenantUuid
          });
        }

        if (notification) {
          await dependencies.upsertOperationalRecord({
            client,
            record: dependencies.workerAdminNotificationRecordWrite({
              notification,
              occurredAt
            }),
            tenantUuid
          });
        }

        await dependencies.appendAuditLogEntry({
          action: importRun.status === "applied"
            ? "roster.import.applied"
            : importRun.status === "blocked"
              ? "roster.import.blocked"
              : "roster.import.validated",
          authority,
          client,
          createdAt: input.now,
          entityId: importRun.id,
          entityType: "roster_import",
          metadata: workerRosterImportAuditMetadata(importRun),
          request: input.request,
          requestId: input.requestId,
          tenantExternalKey: input.tenantExternalKey,
          tenantUuid
        });

        return importRun;
      }
    });
  }

  async function updateAdminNotificationStatusInPostgres(input: {
    audience: string;
    config: Config;
    connectionString: string;
    createPostgresClient(connectionString: string): PostgresClientLike;
    notificationId: string;
    now: Date;
    request: Request;
    requestId: string;
    status: WorkerAdminNotificationStatusInput["status"];
    tenantExternalKey: string;
  }): Promise<WorkerAdminNotification> {
    const sessionProof = dependencies.requiredSessionProof(input.request);
    const tenantUuid = await dependencies.tenantExternalKeyToUuid("enterprise_tenant", input.tenantExternalKey);

    return withWorkerPostgresTransaction({
      serviceName: dependencies.serviceName,
      clientEndError: "admin_notification_status_write_model_client_end_failed",
      connectionString: input.connectionString,
      createPostgresClient: input.createPostgresClient,
      rollbackError: "admin_notification_status_write_model_rollback_failed",
      run: async (client) => {
        await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenantUuid]);
        const authority = await dependencies.authorizeWorkerSessionForRoute({
          audience: input.audience,
          client,
          config: input.config,
          now: input.now,
          permission: "roster.manage",
          request: input.request,
          sessionProof,
          tenantExternalKey: input.tenantExternalKey,
          tenantUuid
        });

        const notificationResult = await client.query(adminNotificationForStatusForUpdateSql, [
          tenantUuid,
          input.notificationId
        ]);
        const existingNotification = notificationResult.rows[0]
          ? await dependencies.adminNotificationFromOperationalRow({
              row: notificationResult.rows[0] as AdminNotificationOperationalRow,
              tenantExternalKey: input.tenantExternalKey
            })
          : undefined;

        if (!existingNotification) {
          throw dependencies.createAuthorizationError(404, "admin_notification_not_found");
        }

        const occurredAt = input.now.toISOString();
        const notification = applyWorkerAdminNotificationStatusUpdate({
          notification: existingNotification,
          now: occurredAt,
          status: input.status
        });

        await dependencies.upsertOperationalRecord({
          client,
          record: dependencies.workerAdminNotificationRecordWrite({
            notification,
            occurredAt
          }),
          tenantUuid
        });
        await dependencies.appendAuditLogEntry({
          action: "admin.notification.updated",
          authority,
          client,
          createdAt: input.now,
          entityId: notification.id,
          entityType: "notification",
          metadata: adminNotificationAuditMetadata(existingNotification, input.status),
          request: input.request,
          requestId: input.requestId,
          tenantExternalKey: input.tenantExternalKey,
          tenantUuid
        });

        return notification;
      }
    });
  }

  async function updateImplementationChecklistItemInPostgres(input: {
    audience: string;
    config: Config;
    connectionString: string;
    createPostgresClient(connectionString: string): PostgresClientLike;
    itemId: string;
    now: Date;
    request: Request;
    requestBody: WorkerImplementationChecklistStatusInput;
    requestId: string;
    tenantExternalKey: string;
  }): Promise<WorkerImplementationChecklistItem> {
    const sessionProof = dependencies.requiredSessionProof(input.request);
    const tenantUuid = await dependencies.tenantExternalKeyToUuid("enterprise_tenant", input.tenantExternalKey);

    return withWorkerPostgresTransaction({
      serviceName: dependencies.serviceName,
      clientEndError: "implementation_checklist_write_model_client_end_failed",
      connectionString: input.connectionString,
      createPostgresClient: input.createPostgresClient,
      rollbackError: "implementation_checklist_write_model_rollback_failed",
      run: async (client) => {
        await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenantUuid]);
        const authority = await dependencies.authorizeWorkerSessionForRoute({
          audience: input.audience,
          client,
          config: input.config,
          now: input.now,
          permission: "implementation.manage",
          request: input.request,
          sessionProof,
          tenantExternalKey: input.tenantExternalKey,
          tenantUuid
        });

        const itemResult = await client.query(implementationChecklistItemForStatusForUpdateSql, [
          tenantUuid,
          input.itemId
        ]);
        const existingItem = itemResult.rows[0]
          ? await dependencies.implementationChecklistItemFromOperationalRow({
              row: itemResult.rows[0] as ImplementationChecklistOperationalRow,
              tenantExternalKey: input.tenantExternalKey
            })
          : undefined;

        if (!existingItem) {
          throw dependencies.createAuthorizationError(404, "implementation_checklist_item_not_found");
        }

        const occurredAt = input.now.toISOString();
        const item = dependencies.applyWorkerImplementationChecklistStatusUpdate({
          item: existingItem,
          now: occurredAt,
          request: input.requestBody
        });

        await dependencies.upsertOperationalRecord({
          client,
          record: dependencies.workerImplementationChecklistRecordWrite({
            item,
            occurredAt
          }),
          tenantUuid
        });
        await dependencies.appendAuditLogEntry({
          action: "implementation.step.updated",
          authority,
          client,
          createdAt: input.now,
          entityId: item.id,
          entityType: "implementation_step",
          metadata: dependencies.implementationChecklistAuditMetadata(existingItem, input.requestBody),
          request: input.request,
          requestId: input.requestId,
          tenantExternalKey: input.tenantExternalKey,
          tenantUuid
        });

        return item;
      }
    });
  }

  return {
    runRosterImportInPostgres,
    runRosterSyncJobInPostgres,
    updateAdminNotificationStatusInPostgres,
    updateImplementationChecklistItemInPostgres,
    updateRosterImportIssueStatusInPostgres,
    upsertRosterSyncJobInPostgres
  };
}
