import type { QueryResultRow } from "pg";
import { isRecord, isoTimestamp, nonEmptyString } from "./requestPrimitives";
import type { PostgresClientLike } from "./postgresTransaction";
import { withWorkerPostgresTransaction } from "./postgresTransaction";
import {
  dataSubjectRequestStatuses,
  type DataSubjectRequestStatus,
  type WorkerDataSubjectRequestStatusInput
} from "./dataSubjectRequestPrimitives";
import type { WorkerDataGovernanceHardeningInput } from "./dataGovernanceHardeningPrimitives";
import type {
  DataRetentionMode,
  WorkerDataRetentionRunInput
} from "./dataRetentionPrimitives";

export type {
  DataSubjectRequestStatus,
  WorkerDataSubjectRequestStatusInput
} from "./dataSubjectRequestPrimitives";
export type { WorkerDataGovernanceHardeningInput } from "./dataGovernanceHardeningPrimitives";
export type {
  DataRetentionMode,
  WorkerDataRetentionRunInput
} from "./dataRetentionPrimitives";

/**
 * Slice S24 (`dataGovernanceWriteModel.ts`) extracts the data-governance
 * write boundary: data retention runs, data exports, report exports, data
 * subject request creation/status changes, and the data-governance
 * readiness-hardening batch. The route modules were already split, so this
 * slice moves the remaining transaction/business write model out of the
 * monolith while keeping shared read-model/report helpers injected.
 *
 * The report-export path intentionally keeps its shared helper cluster
 * injected because it is still used by renewal-readiness hardening. By
 * contrast, the DSR/export/retention SQL constants and validation/build
 * helpers are exclusive to this write boundary and move with the module.
 */

export type DataSubjectRequestType = "access" | "export" | "correction" | "deletion";
export type DataExportScope = "tenant" | "resources" | "students" | "audit";
export type DataExportFormat = "json" | "csv";
export type DataExportStatus = "queued" | "completed" | "failed";
export type EnterpriseReportType =
  | "usage_summary"
  | "audit_activity"
  | "capacity_planning"
  | "launch_operations"
  | "access_review_evidence"
  | "launch_evidence"
  | "renewal_evidence"
  | "trust_evidence"
  | "procurement_readiness"
  | "enterprise_evidence_bundle";
export type EnterpriseReportFormat = "json" | "csv";
export type ReportExportStatus = "queued" | "completed" | "failed";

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

export type TenantSecurityPolicy = {
  dataRetentionDays: number;
  legalHoldEnabled: boolean;
  legalHoldReason?: string;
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

export type OperationalRecordDigestRow = QueryResultRow & {
  external_key: string;
  payload: unknown;
  payload_integrity_version: string | null;
  payload_sha256: string | null;
  record_type: string | null;
};

export type DataSubjectRequestOperationalRow = OperationalRecordDigestRow & {
  status: string | null;
  title: string | null;
  updated_at: Date | string | null;
};

export type WorkerDataSubjectRequest = {
  createdAt: string;
  id: string;
  reason?: string;
  requestType: DataSubjectRequestType;
  requesterName: string;
  resolvedAt?: string;
  resolvedByName?: string;
  status: DataSubjectRequestStatus;
  studentId: string;
  studentName: string;
  tenantId: string;
  updatedAt?: string;
};

export type WorkerDataSubjectRequestCreateInput = {
  reason?: string;
  requestType: DataSubjectRequestType;
  requesterName: string;
  studentId: string;
};

export type WorkerDataSubjectRequestStudent = {
  id: string;
  name: string;
  organizationUnitId?: string;
  status: "active";
  tenantId: string;
};

export type WorkerDataExportCreateInput = {
  format: DataExportFormat;
  organizationUnitId?: string;
  scope: DataExportScope;
  studentId?: string;
};

export type WorkerDataExport = {
  completedAt: string;
  createdAt: string;
  downloadUrl: string;
  format: DataExportFormat;
  id: string;
  organizationUnitId?: string;
  recordCount: number;
  requestedById: string;
  requestedByName: string;
  scope: DataExportScope;
  status: DataExportStatus;
  studentId?: string;
  tenantId: string;
};

export type WorkerReportExportCreateInput = {
  format: EnterpriseReportFormat;
  periodEnd?: string;
  periodStart?: string;
  reportType: EnterpriseReportType;
};

export type WorkerReportExportMetrics = {
  criticalRiskCount: number;
  recordCount: number;
  remediationActionCount: number;
  riskCount: number;
};

export type WorkerReportExport = {
  completedAt: string;
  createdAt: string;
  criticalRiskCount: number;
  downloadUrl: string;
  format: EnterpriseReportFormat;
  id: string;
  periodEnd: string;
  periodStart: string;
  recordCount: number;
  remediationActionCount: number;
  reportType: EnterpriseReportType;
  requestedById: string;
  requestedByName: string;
  riskCount: number;
  status: ReportExportStatus;
  tenantId: string;
};

export type WorkerDataRetentionSummary = {
  auditLog: number;
  expiredInvitations: number;
  expiredSessions: number;
  policyDecisions: number;
  policyViolations: number;
};

export type WorkerDataRetentionRun = {
  completedAt: string;
  createdAt: string;
  cutoffDate: string;
  id: string;
  legalHoldEnabled?: boolean;
  legalHoldReason?: string;
  mode: DataRetentionMode;
  removed: WorkerDataRetentionSummary;
  retentionDays: number;
  startedById: string;
  startedByName: string;
  status: "completed";
  summary: WorkerDataRetentionSummary;
  tenantId: string;
};

export type DataGovernanceReadinessResult<ReadinessEvidencePackets extends {
  procurementReadiness: unknown;
  trustEvidence: unknown;
}> = {
  openDataSubjectRequests: number;
  procurementReadiness: ReadinessEvidencePackets["procurementReadiness"];
  trustEvidence: ReadinessEvidencePackets["trustEvidence"];
  updatedRequestIds: string[];
};

const dataSubjectRequestForStatusForUpdateSql = `
SELECT records.external_key, records.record_type, records.status, records.title,
  records.payload, records.payload_sha256, records.payload_integrity_version, records.updated_at
FROM enterprise_operational_records records
WHERE records.tenant_id = $1
  AND records.record_type = 'data_subject_request'
  AND records.external_key = $2
  AND records.deleted_at IS NULL
FOR UPDATE
`;
const dataSubjectRequestsForHardeningForUpdateSql = `
/* data_subject_requests_for_hardening_for_update */
SELECT records.external_key, records.record_type, records.status, records.title,
  records.payload, records.payload_sha256, records.payload_integrity_version, records.updated_at
FROM enterprise_operational_records records
WHERE records.tenant_id = $1
  AND records.record_type = 'data_subject_request'
  AND records.status IN ('open', 'in_review')
  AND records.deleted_at IS NULL
ORDER BY records.updated_at ASC NULLS LAST, records.external_key ASC
FOR UPDATE
`;
const dataSubjectRequestCreateStudentForUpdateSql = `
/* data_subject_request_create_student_for_update */
SELECT users.id::text AS student_uuid,
  users.external_key AS student_external_key,
  users.name AS student_name,
  users.status AS student_status,
  users.user_type AS student_user_type,
  organization_units.external_key AS organization_unit_external_key,
  EXISTS (
    SELECT 1
    FROM enterprise_user_roles roles
    WHERE roles.tenant_id = users.tenant_id
      AND roles.user_id = users.id
      AND roles.role = 'student'
  ) AS has_student_role
FROM enterprise_users users
LEFT JOIN enterprise_organization_units organization_units
  ON organization_units.id = users.organization_unit_id
  AND organization_units.tenant_id = users.tenant_id
  AND organization_units.deleted_at IS NULL
WHERE users.tenant_id = $1
  AND users.external_key = $2
  AND users.user_type = 'student'
  AND users.deleted_at IS NULL
LIMIT 1
FOR UPDATE OF users
`;
const dataExportStudentForScopeSql = `
/* data_export_student_for_scope */
SELECT users.external_key AS student_external_key
FROM enterprise_users users
WHERE users.tenant_id = $1
  AND users.external_key = $2
  AND users.user_type = 'student'
  AND users.deleted_at IS NULL
LIMIT 1
FOR UPDATE OF users
`;
const dataExportOrganizationUnitForScopeSql = `
/* data_export_organization_unit_for_scope */
SELECT organization_units.external_key AS organization_unit_external_key
FROM enterprise_organization_units organization_units
WHERE organization_units.tenant_id = $1
  AND organization_units.external_key = $2
  AND organization_units.deleted_at IS NULL
LIMIT 1
FOR UPDATE OF organization_units
`;
const dataExportStudentsRecordCountSql = `
/* data_export_students_record_count */
SELECT COUNT(*)::int AS record_count
FROM enterprise_users users
LEFT JOIN enterprise_organization_units organization_units
  ON organization_units.id = users.organization_unit_id
  AND organization_units.tenant_id = users.tenant_id
  AND organization_units.deleted_at IS NULL
WHERE users.tenant_id = $1
  AND users.user_type = 'student'
  AND users.deleted_at IS NULL
  AND ($2::text IS NULL OR users.external_key = $2)
  AND ($3::text IS NULL OR organization_units.external_key = $3)
`;
const dataExportResourcesRecordCountSql = `
/* data_export_resources_record_count */
SELECT (
  (
    SELECT COUNT(*)::int
    FROM enterprise_assignments assignments
    WHERE assignments.tenant_id = $1
      AND assignments.resource_id IS NOT NULL
      AND assignments.deleted_at IS NULL
  ) +
  (
    SELECT COUNT(*)::int
    FROM enterprise_resource_templates templates
    WHERE templates.tenant_id = $1
      AND templates.deleted_at IS NULL
  )
)::int AS record_count
`;
const dataExportAuditRecordCountSql = `
/* data_export_audit_record_count */
SELECT (
  (
    SELECT COUNT(*)::int
    FROM enterprise_policy_decisions decisions
    WHERE decisions.tenant_id = $1
  ) +
  (
    SELECT COUNT(*)::int
    FROM enterprise_operational_records records
    WHERE records.tenant_id = $1
      AND records.record_type = 'policy_violation'
      AND records.deleted_at IS NULL
  )
)::int AS record_count
`;
const dataExportTenantRecordCountSql = `
/* data_export_tenant_record_count */
SELECT (
  (
    SELECT COUNT(*)::int
    FROM enterprise_users users
    WHERE users.tenant_id = $1
      AND users.user_type = 'staff'
      AND users.deleted_at IS NULL
  ) +
  (
    SELECT COUNT(*)::int
    FROM enterprise_users users
    WHERE users.tenant_id = $1
      AND users.user_type = 'student'
      AND users.deleted_at IS NULL
  ) +
  (
    SELECT COUNT(*)::int
    FROM enterprise_classrooms classrooms
    WHERE classrooms.tenant_id = $1
      AND classrooms.deleted_at IS NULL
  ) +
  (
    SELECT COUNT(*)::int
    FROM enterprise_assignments assignments
    WHERE assignments.tenant_id = $1
      AND assignments.deleted_at IS NULL
  ) +
  (
    SELECT COUNT(*)::int
    FROM enterprise_operational_records records
    WHERE records.tenant_id = $1
      AND records.record_type = 'approval_request'
      AND records.deleted_at IS NULL
  ) +
  (
    SELECT COUNT(*)::int
    FROM enterprise_resource_templates templates
    WHERE templates.tenant_id = $1
      AND templates.deleted_at IS NULL
  )
)::int AS record_count
`;
const dataRetentionTenantPolicyForUpdateSql = `
/* data_retention_tenant_policy_for_update */
SELECT settings
FROM enterprise_tenants
WHERE id = $1
  AND deleted_at IS NULL
LIMIT 1
FOR UPDATE
`;
const dataRetentionSummarySql = `
/* data_retention_summary */
WITH policy_violations AS (
  SELECT records.id
  FROM enterprise_operational_records records
  WHERE records.tenant_id = $1
    AND records.record_type = 'policy_violation'
    AND records.deleted_at IS NULL
    AND COALESCE(
      CASE
        WHEN records.payload->>'createdAt' ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}(\\.[0-9]{1,6})?(Z|[+-][0-9]{2}:[0-9]{2})$'
        THEN (records.payload->>'createdAt')::timestamptz
        ELSE NULL
      END,
      records.created_at
    ) < $2::timestamptz
)
SELECT
  (SELECT COUNT(*)::int FROM enterprise_audit_log audit WHERE audit.tenant_id = $1 AND audit.created_at < $2::timestamptz) AS audit_log,
  (SELECT COUNT(*)::int FROM enterprise_policy_decisions decisions WHERE decisions.tenant_id = $1 AND decisions.created_at < $2::timestamptz) AS policy_decisions,
  (SELECT COUNT(*)::int FROM policy_violations) AS policy_violations,
  (
    SELECT COUNT(*)::int
    FROM enterprise_sessions sessions
    WHERE sessions.tenant_id = $1
      AND sessions.status <> 'active'
      AND COALESCE(sessions.expires_at, sessions.revoked_at) < $2::timestamptz
  ) AS expired_sessions,
  (
    SELECT COUNT(*)::int
    FROM enterprise_invitations invitations
    WHERE invitations.tenant_id = $1
      AND invitations.status <> 'pending'
      AND invitations.deleted_at IS NULL
      AND COALESCE(invitations.revoked_at, invitations.accepted_at, invitations.expires_at) < $2::timestamptz
  ) AS expired_invitations
`;
const dataRetentionPolicyViolationSoftDeleteSql = `
/* data_retention_policy_violation_soft_delete */
WITH deleted AS (
  UPDATE enterprise_operational_records records
  SET deleted_at = $2::timestamptz,
      updated_at = $2::timestamptz
  WHERE records.tenant_id = $1
    AND records.record_type = 'policy_violation'
    AND records.deleted_at IS NULL
    AND COALESCE(
      CASE
        WHEN records.payload->>'createdAt' ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}(\\.[0-9]{1,6})?(Z|[+-][0-9]{2}:[0-9]{2})$'
        THEN (records.payload->>'createdAt')::timestamptz
        ELSE NULL
      END,
      records.created_at
    ) < $3::timestamptz
  RETURNING records.id
)
SELECT COUNT(*)::int AS removed_count
FROM deleted
`;
const dataRetentionExpiredSessionDeleteSql = `
/* data_retention_expired_session_delete */
WITH deleted AS (
  DELETE FROM enterprise_sessions sessions
  WHERE sessions.tenant_id = $1
    AND sessions.status <> 'active'
    AND COALESCE(sessions.expires_at, sessions.revoked_at) < $2::timestamptz
  RETURNING sessions.id
)
SELECT COUNT(*)::int AS removed_count
FROM deleted
`;
const dataRetentionExpiredInvitationSoftDeleteSql = `
/* data_retention_expired_invitation_soft_delete */
WITH deleted AS (
  UPDATE enterprise_invitations invitations
  SET deleted_at = $2::timestamptz,
      updated_at = $2::timestamptz
  WHERE invitations.tenant_id = $1
    AND invitations.status <> 'pending'
    AND invitations.deleted_at IS NULL
    AND COALESCE(invitations.revoked_at, invitations.accepted_at, invitations.expires_at) < $3::timestamptz
  RETURNING invitations.id
)
SELECT COUNT(*)::int AS removed_count
FROM deleted
`;

export type DataGovernanceWriteModelDependencies<
  Config,
  ReadinessEvidencePackets extends {
    procurementReadiness: unknown;
    trustEvidence: unknown;
  }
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
  assertOperationalRecordPayloadDigest(row: OperationalRecordDigestRow): Promise<void>;
  authorizeWorkerSessionForRoute(input: {
    audience: string;
    client: PostgresClientLike;
    config: Config;
    now: Date;
    permission: "data.manage" | "reports.export";
    request: Request;
    sessionProof: string;
    tenantExternalKey: string;
    tenantUuid: string;
  }): Promise<WorkerSessionAuthority>;
  buildReportExport(input: {
    authority: WorkerSessionAuthority;
    id: string;
    metrics: WorkerReportExportMetrics;
    now: string;
    periodEnd: string;
    periodStart: string;
    requestBody: WorkerReportExportCreateInput;
    tenantExternalKey: string;
  }): WorkerReportExport;
  createAuthorizationError(status: 400 | 401 | 403 | 404 | 409 | 503, code: string): Error;
  generatedReportExportExternalKey(): string;
  readPolicyReadinessEvidencePacketsInTransaction(input: {
    authority: WorkerSessionAuthority;
    client: PostgresClientLike;
    tenantExternalKey: string;
    tenantUuid: string;
  }): Promise<ReadinessEvidencePackets>;
  readReportExportMetrics(input: {
    client: PostgresClientLike;
    periodEnd: string;
    periodStart: string;
    reportType: EnterpriseReportType;
    tenantExternalKey: string;
    tenantUuid: string;
  }): Promise<WorkerReportExportMetrics>;
  reportExportCompletedAuditMetadata(
    reportExport: WorkerReportExport
  ): Record<string, string | number | boolean | null>;
  reportExportPeriod(input: {
    now: Date;
    requestBody: WorkerReportExportCreateInput;
  }): { periodEnd: string; periodStart: string };
  reportExportRecordWrite(input: {
    occurredAt: string;
    reportExport: WorkerReportExport;
  }): WorkerOperationalRecordWrite;
  reportExportRequestedAuditMetadata(
    reportExport: WorkerReportExport
  ): Record<string, string | number | boolean | null>;
  requiredSessionProof(request: Request): string;
  serviceName: string;
  tenantExternalKeyToUuid(scope: string, externalKey: string | undefined): Promise<string>;
  tenantSecurityPolicyFromRow(row: QueryResultRow | undefined): TenantSecurityPolicy;
  upsertOperationalRecord(input: {
    client: PostgresClientLike;
    organizationUnitUuid?: string | null;
    record: WorkerOperationalRecordWrite;
    tenantUuid: string;
  }): Promise<unknown>;
};

export function createDataGovernanceWriteModel<
  Config,
  ReadinessEvidencePackets extends {
    procurementReadiness: unknown;
    trustEvidence: unknown;
  }
>(
  dependencies: DataGovernanceWriteModelDependencies<Config, ReadinessEvidencePackets>
): {
  createDataExportInPostgres(input: {
    audience: string;
    config: Config;
    connectionString: string;
    createPostgresClient(connectionString: string): PostgresClientLike;
    now: Date;
    request: Request;
    requestBody: WorkerDataExportCreateInput;
    requestId: string;
    tenantExternalKey: string;
  }): Promise<WorkerDataExport>;
  createDataRetentionRunInPostgres(input: {
    audience: string;
    config: Config;
    connectionString: string;
    createPostgresClient(connectionString: string): PostgresClientLike;
    now: Date;
    request: Request;
    requestBody: WorkerDataRetentionRunInput;
    requestId: string;
    tenantExternalKey: string;
  }): Promise<WorkerDataRetentionRun>;
  createDataSubjectRequestInPostgres(input: {
    audience: string;
    config: Config;
    connectionString: string;
    createPostgresClient(connectionString: string): PostgresClientLike;
    now: Date;
    request: Request;
    requestBody: WorkerDataSubjectRequestCreateInput;
    requestId: string;
    tenantExternalKey: string;
  }): Promise<WorkerDataSubjectRequest>;
  createReportExportInPostgres(input: {
    audience: string;
    config: Config;
    connectionString: string;
    createPostgresClient(connectionString: string): PostgresClientLike;
    now: Date;
    request: Request;
    requestBody: WorkerReportExportCreateInput;
    requestId: string;
    tenantExternalKey: string;
  }): Promise<WorkerReportExport>;
  hardenDataGovernanceReadinessInPostgres(input: {
    audience: string;
    config: Config;
    connectionString: string;
    createPostgresClient(connectionString: string): PostgresClientLike;
    now: Date;
    request: Request;
    requestBody: WorkerDataGovernanceHardeningInput;
    requestId: string;
    tenantExternalKey: string;
  }): Promise<DataGovernanceReadinessResult<ReadinessEvidencePackets>>;
  updateDataSubjectRequestStatusInPostgres(input: {
    audience: string;
    config: Config;
    connectionString: string;
    createPostgresClient(connectionString: string): PostgresClientLike;
    now: Date;
    request: Request;
    requestBody: WorkerDataSubjectRequestStatusInput;
    requestId: string;
    subjectRequestId: string;
    tenantExternalKey: string;
  }): Promise<WorkerDataSubjectRequest>;
} {
  function authorizationError(
    status: 400 | 401 | 403 | 404 | 409 | 503,
    code: string
  ): Error {
    return dependencies.createAuthorizationError(status, code);
  }

  function generatedWorkerDataExportExternalKey(): string {
    return `export_${crypto.randomUUID().replaceAll("-", "").slice(0, 24)}`;
  }

  function workerDataExportRecordCount(value: unknown): number {
    if (typeof value === "number" && Number.isFinite(value)) {
      return Math.max(0, Math.trunc(value));
    }

    if (typeof value === "string" && /^[0-9]+$/.test(value)) {
      return Math.max(0, Number.parseInt(value, 10));
    }

    throw authorizationError(503, "data_export_record_count_unavailable");
  }

  function workerNonNegativeCount(value: unknown, errorCode: string): number {
    if (typeof value === "number" && Number.isFinite(value)) {
      return Math.max(0, Math.trunc(value));
    }

    if (typeof value === "string" && /^[0-9]+$/.test(value)) {
      return Math.max(0, Number.parseInt(value, 10));
    }

    throw authorizationError(503, errorCode);
  }

  function emptyWorkerDataRetentionSummary(): WorkerDataRetentionSummary {
    return {
      auditLog: 0,
      expiredInvitations: 0,
      expiredSessions: 0,
      policyDecisions: 0,
      policyViolations: 0
    };
  }

  function generatedWorkerDataRetentionRunExternalKey(now: Date): string {
    return `retention_${now.getTime()}_${crypto.randomUUID().slice(0, 8)}`;
  }

  function workerDataRetentionSummaryFromRow(row: QueryResultRow | undefined): WorkerDataRetentionSummary {
    if (!row) {
      throw authorizationError(503, "data_retention_summary_unavailable");
    }

    return {
      auditLog: workerNonNegativeCount(row.audit_log, "data_retention_summary_unavailable"),
      expiredInvitations: workerNonNegativeCount(
        row.expired_invitations,
        "data_retention_summary_unavailable"
      ),
      expiredSessions: workerNonNegativeCount(
        row.expired_sessions,
        "data_retention_summary_unavailable"
      ),
      policyDecisions: workerNonNegativeCount(
        row.policy_decisions,
        "data_retention_summary_unavailable"
      ),
      policyViolations: workerNonNegativeCount(
        row.policy_violations,
        "data_retention_summary_unavailable"
      )
    };
  }

  async function readWorkerDataRetentionSummary(input: {
    client: PostgresClientLike;
    cutoffDate: string;
    tenantUuid: string;
  }): Promise<WorkerDataRetentionSummary> {
    const result = await input.client.query(dataRetentionSummarySql, [
      input.tenantUuid,
      input.cutoffDate
    ]);

    return workerDataRetentionSummaryFromRow(result.rows[0]);
  }

  async function workerDataRetentionRemovedCount(input: {
    client: PostgresClientLike;
    query: string;
    values: readonly unknown[];
  }): Promise<number> {
    const result = await input.client.query(input.query, input.values);

    return workerNonNegativeCount(
      result.rows[0]?.removed_count,
      "data_retention_cleanup_count_unavailable"
    );
  }

  async function applyWorkerDataRetentionCleanup(input: {
    client: PostgresClientLike;
    cutoffDate: string;
    now: Date;
    tenantUuid: string;
  }): Promise<WorkerDataRetentionSummary> {
    const occurredAt = input.now.toISOString();
    const policyViolations = await workerDataRetentionRemovedCount({
      client: input.client,
      query: dataRetentionPolicyViolationSoftDeleteSql,
      values: [input.tenantUuid, occurredAt, input.cutoffDate]
    });
    const expiredSessions = await workerDataRetentionRemovedCount({
      client: input.client,
      query: dataRetentionExpiredSessionDeleteSql,
      values: [input.tenantUuid, input.cutoffDate]
    });
    const expiredInvitations = await workerDataRetentionRemovedCount({
      client: input.client,
      query: dataRetentionExpiredInvitationSoftDeleteSql,
      values: [input.tenantUuid, occurredAt, input.cutoffDate]
    });

    return {
      auditLog: 0,
      expiredInvitations,
      expiredSessions,
      policyDecisions: 0,
      policyViolations
    };
  }

  function buildWorkerDataRetentionRun(input: {
    authority: WorkerSessionAuthority;
    cutoffDate: string;
    id: string;
    now: string;
    policy: TenantSecurityPolicy;
    removed: WorkerDataRetentionSummary;
    requestBody: WorkerDataRetentionRunInput;
    summary: WorkerDataRetentionSummary;
    tenantExternalKey: string;
  }): WorkerDataRetentionRun {
    return {
      completedAt: input.now,
      createdAt: input.now,
      cutoffDate: input.cutoffDate,
      id: input.id,
      legalHoldEnabled: input.policy.legalHoldEnabled,
      ...(input.policy.legalHoldReason ? { legalHoldReason: input.policy.legalHoldReason } : {}),
      mode: input.requestBody.mode,
      removed: input.removed,
      retentionDays: input.policy.dataRetentionDays,
      startedById: input.authority.userExternalKey,
      startedByName: input.authority.userName,
      status: "completed",
      summary: input.summary,
      tenantId: input.tenantExternalKey
    };
  }

  function workerDataRetentionRunRecordWrite(input: {
    occurredAt: string;
    run: WorkerDataRetentionRun;
  }): WorkerOperationalRecordWrite {
    return {
      completedAt: input.run.completedAt,
      externalKey: input.run.id,
      occurredAt: input.occurredAt,
      orderIndex: 0,
      payload: { ...input.run },
      recordType: "data_retention_run",
      relatedEntityId: input.run.mode,
      relatedEntityType: "data_retention",
      status: input.run.status,
      title: "Retention run"
    };
  }

  function dataRetentionRunAuditMetadata(
    run: WorkerDataRetentionRun
  ): Record<string, string | number | boolean | null> {
    return {
      cutoffDate: run.cutoffDate,
      legalHoldEnabled: run.legalHoldEnabled ?? false,
      legalHoldReason: run.legalHoldReason ?? null,
      mode: run.mode,
      preservedAuditLog: run.summary.auditLog - run.removed.auditLog,
      preservedPolicyDecisions: run.summary.policyDecisions - run.removed.policyDecisions,
      removedAuditLog: run.removed.auditLog,
      removedExpiredInvitations: run.removed.expiredInvitations,
      removedExpiredSessions: run.removed.expiredSessions,
      removedPolicyDecisions: run.removed.policyDecisions,
      removedPolicyViolations: run.removed.policyViolations,
      retentionDays: run.retentionDays
    };
  }

  async function assertWorkerDataExportScopeReferences(input: {
    client: PostgresClientLike;
    requestBody: WorkerDataExportCreateInput;
    tenantUuid: string;
  }): Promise<void> {
    if (input.requestBody.studentId) {
      const result = await input.client.query(dataExportStudentForScopeSql, [
        input.tenantUuid,
        input.requestBody.studentId
      ]);

      if (!result.rows[0]) {
        throw authorizationError(404, "data_export_student_not_found");
      }
    }

    if (input.requestBody.organizationUnitId) {
      const result = await input.client.query(dataExportOrganizationUnitForScopeSql, [
        input.tenantUuid,
        input.requestBody.organizationUnitId
      ]);

      if (!result.rows[0]) {
        throw authorizationError(404, "data_export_organization_unit_not_found");
      }
    }
  }

  async function readWorkerDataExportRecordCount(input: {
    client: PostgresClientLike;
    requestBody: WorkerDataExportCreateInput;
    tenantUuid: string;
  }): Promise<number> {
    if (input.requestBody.scope === "students") {
      const result = await input.client.query(dataExportStudentsRecordCountSql, [
        input.tenantUuid,
        input.requestBody.studentId ?? null,
        input.requestBody.organizationUnitId ?? null
      ]);

      return workerDataExportRecordCount(result.rows[0]?.record_count);
    }

    if (input.requestBody.scope === "resources") {
      const result = await input.client.query(dataExportResourcesRecordCountSql, [
        input.tenantUuid
      ]);

      return workerDataExportRecordCount(result.rows[0]?.record_count);
    }

    if (input.requestBody.scope === "audit") {
      const result = await input.client.query(dataExportAuditRecordCountSql, [
        input.tenantUuid
      ]);

      return workerDataExportRecordCount(result.rows[0]?.record_count);
    }

    const result = await input.client.query(dataExportTenantRecordCountSql, [
      input.tenantUuid
    ]);

    return workerDataExportRecordCount(result.rows[0]?.record_count);
  }

  function buildWorkerDataExport(input: {
    authority: WorkerSessionAuthority;
    id: string;
    now: string;
    recordCount: number;
    requestBody: WorkerDataExportCreateInput;
    tenantExternalKey: string;
  }): WorkerDataExport {
    return {
      completedAt: input.now,
      createdAt: input.now,
      downloadUrl: `digentra://exports/${input.tenantExternalKey}/${input.id}.${input.requestBody.format}`,
      format: input.requestBody.format,
      id: input.id,
      ...(input.requestBody.organizationUnitId
        ? { organizationUnitId: input.requestBody.organizationUnitId }
        : {}),
      recordCount: input.recordCount,
      requestedById: input.authority.userExternalKey,
      requestedByName: input.authority.userName,
      scope: input.requestBody.scope,
      status: "completed",
      ...(input.requestBody.studentId ? { studentId: input.requestBody.studentId } : {}),
      tenantId: input.tenantExternalKey
    };
  }

  function workerDataExportRecordWrite(input: {
    dataExport: WorkerDataExport;
    occurredAt: string;
  }): WorkerOperationalRecordWrite {
    return {
      completedAt: input.dataExport.completedAt,
      externalKey: input.dataExport.id,
      occurredAt: input.occurredAt,
      orderIndex: 0,
      payload: { ...input.dataExport },
      recordType: "data_export",
      relatedEntityId:
        input.dataExport.studentId ?? input.dataExport.organizationUnitId ?? input.dataExport.scope,
      relatedEntityType: input.dataExport.studentId
        ? "student"
        : input.dataExport.organizationUnitId
          ? "organization_unit"
          : "data_export_scope",
      status: input.dataExport.status,
      title: `Data export: ${input.dataExport.scope}`
    };
  }

  function dataExportCompletedAuditMetadata(
    dataExport: WorkerDataExport
  ): Record<string, string | number | boolean | null> {
    return {
      format: dataExport.format,
      recordCount: dataExport.recordCount,
      scope: dataExport.scope
    };
  }

  function dataExportRequestedAuditMetadata(
    dataExport: WorkerDataExport
  ): Record<string, string | number | boolean | null> {
    return {
      format: dataExport.format,
      organizationUnitId: dataExport.organizationUnitId ?? null,
      scope: dataExport.scope,
      studentId: dataExport.studentId ?? null
    };
  }

  function dataSubjectRequestInvalidPayload(): Error {
    return new Error("invalid_data_subject_request_operational_payload");
  }

  function isTerminalDataSubjectRequestStatus(status: DataSubjectRequestStatus): boolean {
    return status === "fulfilled" || status === "rejected";
  }

  function dataSubjectRequestStatus(
    value: unknown,
    fallback: unknown
  ): DataSubjectRequestStatus {
    const candidate = nonEmptyString(value) ?? nonEmptyString(fallback);

    if (!candidate || !dataSubjectRequestStatuses.has(candidate as DataSubjectRequestStatus)) {
      throw dataSubjectRequestInvalidPayload();
    }

    return candidate as DataSubjectRequestStatus;
  }

  function dataSubjectRequestType(value: unknown): DataSubjectRequestType {
    const candidate = nonEmptyString(value);

    if (!candidate || !dataSubjectRequestTypes.has(candidate as DataSubjectRequestType)) {
      throw dataSubjectRequestInvalidPayload();
    }

    return candidate as DataSubjectRequestType;
  }

  function requiredDataSubjectRequestText(value: unknown, maxLength = 240): string {
    const candidate = nonEmptyString(value);

    if (!candidate || candidate.length > maxLength) {
      throw dataSubjectRequestInvalidPayload();
    }

    return candidate;
  }

  function optionalDataSubjectRequestText(value: unknown, maxLength = 500): string | undefined {
    const candidate = nonEmptyString(value);

    if (!candidate) {
      return undefined;
    }

    if (candidate.length > maxLength) {
      throw dataSubjectRequestInvalidPayload();
    }

    return candidate;
  }

  function requiredDataSubjectRequestTimestamp(value: unknown): string {
    const timestamp = isoTimestamp(value);

    if (!timestamp) {
      throw dataSubjectRequestInvalidPayload();
    }

    return timestamp;
  }

  function optionalDataSubjectRequestTimestamp(value: unknown): string | undefined {
    if (value === undefined || value === null || value === "") {
      return undefined;
    }

    const timestamp = isoTimestamp(value);

    if (!timestamp) {
      throw dataSubjectRequestInvalidPayload();
    }

    return timestamp;
  }

  async function dataSubjectRequestFromOperationalRow(input: {
    row: DataSubjectRequestOperationalRow;
    tenantExternalKey: string;
  }): Promise<WorkerDataSubjectRequest> {
    await dependencies.assertOperationalRecordPayloadDigest(input.row);

    if (input.row.record_type !== "data_subject_request" || !isRecord(input.row.payload)) {
      throw dataSubjectRequestInvalidPayload();
    }

    const payload = input.row.payload;
    const id = requiredDataSubjectRequestText(payload.id);
    const tenantId = requiredDataSubjectRequestText(payload.tenantId);
    const status = dataSubjectRequestStatus(payload.status, input.row.status);
    const rowStatus = nonEmptyString(input.row.status);
    const createdAt = requiredDataSubjectRequestTimestamp(payload.createdAt ?? input.row.updated_at);
    const updatedAt = optionalDataSubjectRequestTimestamp(payload.updatedAt) ??
      optionalDataSubjectRequestTimestamp(input.row.updated_at);
    const resolvedAt = optionalDataSubjectRequestTimestamp(payload.resolvedAt);
    const createdAtMs = Date.parse(createdAt);
    const updatedAtMs = updatedAt ? Date.parse(updatedAt) : undefined;
    const resolvedAtMs = resolvedAt ? Date.parse(resolvedAt) : undefined;
    const resolvedByName = optionalDataSubjectRequestText(payload.resolvedByName, 120);

    if (
      id !== input.row.external_key ||
      tenantId !== input.tenantExternalKey ||
      (rowStatus && rowStatus !== status) ||
      !Number.isFinite(createdAtMs) ||
      createdAtMs > Date.now() + 300_000 ||
      (updatedAtMs !== undefined && updatedAtMs < createdAtMs) ||
      (updatedAtMs !== undefined && updatedAtMs > Date.now() + 300_000) ||
      (resolvedAtMs !== undefined && resolvedAtMs < createdAtMs) ||
      (resolvedAtMs !== undefined && resolvedAtMs > Date.now() + 300_000) ||
      (isTerminalDataSubjectRequestStatus(status) && (!resolvedAt || !resolvedByName))
    ) {
      throw dataSubjectRequestInvalidPayload();
    }

    return {
      createdAt,
      id,
      ...(optionalDataSubjectRequestText(payload.reason)
        ? { reason: optionalDataSubjectRequestText(payload.reason) }
        : {}),
      requestType: dataSubjectRequestType(payload.requestType),
      requesterName: requiredDataSubjectRequestText(payload.requesterName, 120),
      ...(resolvedAt ? { resolvedAt } : {}),
      ...(resolvedByName ? { resolvedByName } : {}),
      status,
      studentId: requiredDataSubjectRequestText(payload.studentId),
      studentName: requiredDataSubjectRequestText(payload.studentName, 160),
      tenantId,
      ...(updatedAt ? { updatedAt } : {})
    };
  }

  function applyWorkerDataSubjectRequestStatusUpdate(input: {
    actorName: string;
    now: string;
    request: WorkerDataSubjectRequest;
    status: DataSubjectRequestStatus;
  }): WorkerDataSubjectRequest {
    const terminalStatus = isTerminalDataSubjectRequestStatus(input.status);

    return {
      ...input.request,
      ...(terminalStatus
        ? {
            resolvedAt: input.now,
            resolvedByName: input.actorName
          }
        : {}),
      status: input.status,
      updatedAt: input.now
    };
  }

  function workerDataSubjectRequestRecordWrite(input: {
    occurredAt: string;
    request: WorkerDataSubjectRequest;
  }): WorkerOperationalRecordWrite {
    return {
      externalKey: input.request.id,
      occurredAt: input.occurredAt,
      orderIndex: 0,
      payload: { ...input.request },
      recordType: "data_subject_request",
      relatedEntityId: input.request.studentId,
      relatedEntityType: "student",
      status: input.request.status,
      title: `Data request: ${input.request.requestType}`
    };
  }

  function dataSubjectRequestAuditMetadata(input: {
    now: string;
    status: DataSubjectRequestStatus;
  }): Record<string, string | number | boolean | null> {
    return {
      resolvedAt: isTerminalDataSubjectRequestStatus(input.status) ? input.now : null,
      status: input.status
    };
  }

  function generatedWorkerDataSubjectRequestExternalKey(): string {
    return `dsr_${crypto.randomUUID().replaceAll("-", "").slice(0, 24)}`;
  }

  function dataSubjectRequestStudentFromRow(input: {
    row: QueryResultRow | undefined;
    tenantExternalKey: string;
  }): WorkerDataSubjectRequestStudent {
    if (!input.row) {
      throw authorizationError(404, "data_subject_request_student_not_found");
    }

    const id = nonEmptyString(input.row.student_external_key);
    const name = nonEmptyString(input.row.student_name);
    const status = nonEmptyString(input.row.student_status);
    const userType = nonEmptyString(input.row.student_user_type);
    const hasStudentRole =
      input.row.has_student_role === true ||
      input.row.has_student_role === "true" ||
      input.row.has_student_role === "t";

    if (!id || !name || userType !== "student") {
      throw authorizationError(404, "data_subject_request_student_not_found");
    }

    if (status !== "active") {
      throw authorizationError(409, "data_subject_request_student_inactive");
    }

    if (!hasStudentRole) {
      throw authorizationError(409, "data_subject_request_student_role_missing");
    }

    return {
      id,
      name,
      ...(nonEmptyString(input.row.organization_unit_external_key)
        ? { organizationUnitId: nonEmptyString(input.row.organization_unit_external_key) }
        : {}),
      status: "active",
      tenantId: input.tenantExternalKey
    };
  }

  function buildWorkerDataSubjectRequest(input: {
    id: string;
    now: string;
    requestBody: WorkerDataSubjectRequestCreateInput;
    student: WorkerDataSubjectRequestStudent;
    tenantExternalKey: string;
  }): WorkerDataSubjectRequest {
    return {
      createdAt: input.now,
      id: input.id,
      ...(input.requestBody.reason ? { reason: input.requestBody.reason } : {}),
      requestType: input.requestBody.requestType,
      requesterName: input.requestBody.requesterName,
      status: "open",
      studentId: input.student.id,
      studentName: input.student.name,
      tenantId: input.tenantExternalKey,
      updatedAt: input.now
    };
  }

  function dataSubjectRequestCreatedAuditMetadata(
    request: WorkerDataSubjectRequest
  ): Record<string, string | number | boolean | null> {
    return {
      requestType: request.requestType,
      status: request.status,
      studentId: request.studentId
    };
  }

  async function createDataRetentionRunInPostgres(input: {
    audience: string;
    config: Config;
    connectionString: string;
    createPostgresClient(connectionString: string): PostgresClientLike;
    now: Date;
    request: Request;
    requestBody: WorkerDataRetentionRunInput;
    requestId: string;
    tenantExternalKey: string;
  }): Promise<WorkerDataRetentionRun> {
    const sessionProof = dependencies.requiredSessionProof(input.request);
    const tenantUuid = await dependencies.tenantExternalKeyToUuid("enterprise_tenant", input.tenantExternalKey);

    return withWorkerPostgresTransaction({
      serviceName: dependencies.serviceName,
      clientEndError: "data_retention_run_write_model_client_end_failed",
      connectionString: input.connectionString,
      createPostgresClient: input.createPostgresClient,
      rollbackError: "data_retention_run_write_model_rollback_failed",
      run: async (client) => {
        await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenantUuid]);
        const authority = await dependencies.authorizeWorkerSessionForRoute({
          audience: input.audience,
          client,
          config: input.config,
          now: input.now,
          permission: "data.manage",
          request: input.request,
          sessionProof,
          tenantExternalKey: input.tenantExternalKey,
          tenantUuid
        });

        const tenantPolicyResult = await client.query(dataRetentionTenantPolicyForUpdateSql, [
          tenantUuid
        ]);

        if (!tenantPolicyResult.rows[0]) {
          throw authorizationError(404, "tenant_settings_not_found");
        }

        const policy = dependencies.tenantSecurityPolicyFromRow(tenantPolicyResult.rows[0]);
        const cutoffDate = new Date(
          input.now.getTime() - policy.dataRetentionDays * 24 * 60 * 60 * 1000
        ).toISOString();
        const summary = await readWorkerDataRetentionSummary({
          client,
          cutoffDate,
          tenantUuid
        });
        const shouldApplyRemoval = input.requestBody.mode === "apply" && !policy.legalHoldEnabled;
        const removed = shouldApplyRemoval
          ? await applyWorkerDataRetentionCleanup({
              client,
              cutoffDate,
              now: input.now,
              tenantUuid
            })
          : emptyWorkerDataRetentionSummary();
        const occurredAt = input.now.toISOString();
        const run = buildWorkerDataRetentionRun({
          authority,
          cutoffDate,
          id: generatedWorkerDataRetentionRunExternalKey(input.now),
          now: occurredAt,
          policy,
          removed,
          requestBody: input.requestBody,
          summary,
          tenantExternalKey: input.tenantExternalKey
        });

        await dependencies.upsertOperationalRecord({
          client,
          record: workerDataRetentionRunRecordWrite({
            occurredAt,
            run
          }),
          tenantUuid
        });
        await dependencies.appendAuditLogEntry({
          action: "data.retention.run",
          authority,
          client,
          createdAt: input.now,
          entityId: run.id,
          entityType: "retention_run",
          metadata: dataRetentionRunAuditMetadata(run),
          request: input.request,
          requestId: input.requestId,
          tenantExternalKey: input.tenantExternalKey,
          tenantUuid
        });

        return run;
      }
    });
  }

  async function createDataExportInPostgres(input: {
    audience: string;
    config: Config;
    connectionString: string;
    createPostgresClient(connectionString: string): PostgresClientLike;
    now: Date;
    request: Request;
    requestBody: WorkerDataExportCreateInput;
    requestId: string;
    tenantExternalKey: string;
  }): Promise<WorkerDataExport> {
    const sessionProof = dependencies.requiredSessionProof(input.request);
    const tenantUuid = await dependencies.tenantExternalKeyToUuid("enterprise_tenant", input.tenantExternalKey);

    return withWorkerPostgresTransaction({
      serviceName: dependencies.serviceName,
      clientEndError: "data_export_create_write_model_client_end_failed",
      connectionString: input.connectionString,
      createPostgresClient: input.createPostgresClient,
      rollbackError: "data_export_create_write_model_rollback_failed",
      run: async (client) => {
        await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenantUuid]);
        const authority = await dependencies.authorizeWorkerSessionForRoute({
          audience: input.audience,
          client,
          config: input.config,
          now: input.now,
          permission: "data.manage",
          request: input.request,
          sessionProof,
          tenantExternalKey: input.tenantExternalKey,
          tenantUuid
        });
        await assertWorkerDataExportScopeReferences({
          client,
          requestBody: input.requestBody,
          tenantUuid
        });

        const recordCount = await readWorkerDataExportRecordCount({
          client,
          requestBody: input.requestBody,
          tenantUuid
        });
        const occurredAt = input.now.toISOString();
        const dataExport = buildWorkerDataExport({
          authority,
          id: generatedWorkerDataExportExternalKey(),
          now: occurredAt,
          recordCount,
          requestBody: input.requestBody,
          tenantExternalKey: input.tenantExternalKey
        });

        await dependencies.upsertOperationalRecord({
          client,
          record: workerDataExportRecordWrite({
            dataExport,
            occurredAt
          }),
          tenantUuid
        });
        await dependencies.appendAuditLogEntry({
          action: "data.export.completed",
          authority,
          client,
          createdAt: input.now,
          entityId: dataExport.id,
          entityType: "data_export",
          metadata: dataExportCompletedAuditMetadata(dataExport),
          request: input.request,
          requestId: input.requestId,
          tenantExternalKey: input.tenantExternalKey,
          tenantUuid
        });
        await dependencies.appendAuditLogEntry({
          action: "data.export.requested",
          authority,
          client,
          createdAt: input.now,
          entityId: dataExport.id,
          entityType: "data_export",
          metadata: dataExportRequestedAuditMetadata(dataExport),
          request: input.request,
          requestId: input.requestId,
          tenantExternalKey: input.tenantExternalKey,
          tenantUuid
        });

        return dataExport;
      }
    });
  }

  async function createReportExportInPostgres(input: {
    audience: string;
    config: Config;
    connectionString: string;
    createPostgresClient(connectionString: string): PostgresClientLike;
    now: Date;
    request: Request;
    requestBody: WorkerReportExportCreateInput;
    requestId: string;
    tenantExternalKey: string;
  }): Promise<WorkerReportExport> {
    const sessionProof = dependencies.requiredSessionProof(input.request);
    const tenantUuid = await dependencies.tenantExternalKeyToUuid("enterprise_tenant", input.tenantExternalKey);

    return withWorkerPostgresTransaction({
      serviceName: dependencies.serviceName,
      clientEndError: "report_export_create_write_model_client_end_failed",
      connectionString: input.connectionString,
      createPostgresClient: input.createPostgresClient,
      rollbackError: "report_export_create_write_model_rollback_failed",
      run: async (client) => {
        await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenantUuid]);
        const authority = await dependencies.authorizeWorkerSessionForRoute({
          audience: input.audience,
          client,
          config: input.config,
          now: input.now,
          permission: "reports.export",
          request: input.request,
          sessionProof,
          tenantExternalKey: input.tenantExternalKey,
          tenantUuid
        });

        const period = dependencies.reportExportPeriod({
          now: input.now,
          requestBody: input.requestBody
        });
        const metrics = await dependencies.readReportExportMetrics({
          client,
          periodEnd: period.periodEnd,
          periodStart: period.periodStart,
          reportType: input.requestBody.reportType,
          tenantExternalKey: input.tenantExternalKey,
          tenantUuid
        });
        const occurredAt = input.now.toISOString();
        const reportExport = dependencies.buildReportExport({
          authority,
          id: dependencies.generatedReportExportExternalKey(),
          metrics,
          now: occurredAt,
          periodEnd: period.periodEnd,
          periodStart: period.periodStart,
          requestBody: input.requestBody,
          tenantExternalKey: input.tenantExternalKey
        });

        await dependencies.upsertOperationalRecord({
          client,
          record: dependencies.reportExportRecordWrite({
            occurredAt,
            reportExport
          }),
          tenantUuid
        });
        await dependencies.appendAuditLogEntry({
          action: "report.export.completed",
          authority,
          client,
          createdAt: input.now,
          entityId: reportExport.id,
          entityType: "report_export",
          metadata: dependencies.reportExportCompletedAuditMetadata(reportExport),
          request: input.request,
          requestId: input.requestId,
          tenantExternalKey: input.tenantExternalKey,
          tenantUuid
        });
        await dependencies.appendAuditLogEntry({
          action: "report.export.requested",
          authority,
          client,
          createdAt: input.now,
          entityId: reportExport.id,
          entityType: "report_export",
          metadata: dependencies.reportExportRequestedAuditMetadata(reportExport),
          request: input.request,
          requestId: input.requestId,
          tenantExternalKey: input.tenantExternalKey,
          tenantUuid
        });

        return reportExport;
      }
    });
  }

  async function createDataSubjectRequestInPostgres(input: {
    audience: string;
    config: Config;
    connectionString: string;
    createPostgresClient(connectionString: string): PostgresClientLike;
    now: Date;
    request: Request;
    requestBody: WorkerDataSubjectRequestCreateInput;
    requestId: string;
    tenantExternalKey: string;
  }): Promise<WorkerDataSubjectRequest> {
    const sessionProof = dependencies.requiredSessionProof(input.request);
    const tenantUuid = await dependencies.tenantExternalKeyToUuid("enterprise_tenant", input.tenantExternalKey);

    return withWorkerPostgresTransaction({
      serviceName: dependencies.serviceName,
      clientEndError: "data_subject_request_create_write_model_client_end_failed",
      connectionString: input.connectionString,
      createPostgresClient: input.createPostgresClient,
      rollbackError: "data_subject_request_create_write_model_rollback_failed",
      run: async (client) => {
        await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenantUuid]);
        const authority = await dependencies.authorizeWorkerSessionForRoute({
          audience: input.audience,
          client,
          config: input.config,
          now: input.now,
          permission: "data.manage",
          request: input.request,
          sessionProof,
          tenantExternalKey: input.tenantExternalKey,
          tenantUuid
        });

        const studentResult = await client.query(dataSubjectRequestCreateStudentForUpdateSql, [
          tenantUuid,
          input.requestBody.studentId
        ]);
        const student = dataSubjectRequestStudentFromRow({
          row: studentResult.rows[0],
          tenantExternalKey: input.tenantExternalKey
        });
        const occurredAt = input.now.toISOString();
        const request = buildWorkerDataSubjectRequest({
          id: generatedWorkerDataSubjectRequestExternalKey(),
          now: occurredAt,
          requestBody: input.requestBody,
          student,
          tenantExternalKey: input.tenantExternalKey
        });

        await dependencies.upsertOperationalRecord({
          client,
          record: workerDataSubjectRequestRecordWrite({
            occurredAt,
            request
          }),
          tenantUuid
        });
        await dependencies.appendAuditLogEntry({
          action: "data.subject_request.created",
          authority,
          client,
          createdAt: input.now,
          entityId: request.id,
          entityType: "data_subject_request",
          metadata: dataSubjectRequestCreatedAuditMetadata(request),
          request: input.request,
          requestId: input.requestId,
          tenantExternalKey: input.tenantExternalKey,
          tenantUuid
        });

        return request;
      }
    });
  }

  async function updateDataSubjectRequestStatusInPostgres(input: {
    audience: string;
    config: Config;
    connectionString: string;
    createPostgresClient(connectionString: string): PostgresClientLike;
    now: Date;
    request: Request;
    requestBody: WorkerDataSubjectRequestStatusInput;
    requestId: string;
    subjectRequestId: string;
    tenantExternalKey: string;
  }): Promise<WorkerDataSubjectRequest> {
    const sessionProof = dependencies.requiredSessionProof(input.request);
    const tenantUuid = await dependencies.tenantExternalKeyToUuid("enterprise_tenant", input.tenantExternalKey);

    return withWorkerPostgresTransaction({
      serviceName: dependencies.serviceName,
      clientEndError: "data_subject_request_status_write_model_client_end_failed",
      connectionString: input.connectionString,
      createPostgresClient: input.createPostgresClient,
      rollbackError: "data_subject_request_status_write_model_rollback_failed",
      run: async (client) => {
        await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenantUuid]);
        const authority = await dependencies.authorizeWorkerSessionForRoute({
          audience: input.audience,
          client,
          config: input.config,
          now: input.now,
          permission: "data.manage",
          request: input.request,
          sessionProof,
          tenantExternalKey: input.tenantExternalKey,
          tenantUuid
        });

        const requestResult = await client.query(dataSubjectRequestForStatusForUpdateSql, [
          tenantUuid,
          input.subjectRequestId
        ]);
        const existingRequest = requestResult.rows[0]
          ? await dataSubjectRequestFromOperationalRow({
              row: requestResult.rows[0] as DataSubjectRequestOperationalRow,
              tenantExternalKey: input.tenantExternalKey
            })
          : undefined;

        if (!existingRequest) {
          throw authorizationError(404, "data_subject_request_not_found");
        }

        const occurredAt = input.now.toISOString();
        const updatedRequest = applyWorkerDataSubjectRequestStatusUpdate({
          actorName: authority.userName,
          now: occurredAt,
          request: existingRequest,
          status: input.requestBody.status
        });

        await dependencies.upsertOperationalRecord({
          client,
          record: workerDataSubjectRequestRecordWrite({
            occurredAt,
            request: updatedRequest
          }),
          tenantUuid
        });
        await dependencies.appendAuditLogEntry({
          action: "data.subject_request.updated",
          authority,
          client,
          createdAt: input.now,
          entityId: updatedRequest.id,
          entityType: "data_subject_request",
          metadata: dataSubjectRequestAuditMetadata({
            now: occurredAt,
            status: input.requestBody.status
          }),
          request: input.request,
          requestId: input.requestId,
          tenantExternalKey: input.tenantExternalKey,
          tenantUuid
        });

        return updatedRequest;
      }
    });
  }

  async function hardenDataGovernanceReadinessInPostgres(input: {
    audience: string;
    config: Config;
    connectionString: string;
    createPostgresClient(connectionString: string): PostgresClientLike;
    now: Date;
    request: Request;
    requestBody: WorkerDataGovernanceHardeningInput;
    requestId: string;
    tenantExternalKey: string;
  }): Promise<DataGovernanceReadinessResult<ReadinessEvidencePackets>> {
    const sessionProof = dependencies.requiredSessionProof(input.request);
    const tenantUuid = await dependencies.tenantExternalKeyToUuid("enterprise_tenant", input.tenantExternalKey);

    return withWorkerPostgresTransaction({
      serviceName: dependencies.serviceName,
      beginStatement: "BEGIN ISOLATION LEVEL SERIALIZABLE",
      clientEndError: "data_governance_hardening_write_model_client_end_failed",
      connectionString: input.connectionString,
      createPostgresClient: input.createPostgresClient,
      rollbackError: "data_governance_hardening_write_model_rollback_failed",
      run: async (client) => {
        await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenantUuid]);
        const authority = await dependencies.authorizeWorkerSessionForRoute({
          audience: input.audience,
          client,
          config: input.config,
          now: input.now,
          permission: "data.manage",
          request: input.request,
          sessionProof,
          tenantExternalKey: input.tenantExternalKey,
          tenantUuid
        });

        const openRequestResult = await client.query(dataSubjectRequestsForHardeningForUpdateSql, [
          tenantUuid
        ]);
        const nowIso = input.now.toISOString();
        const openRequests = await Promise.all(
          openRequestResult.rows.map((row) =>
            dataSubjectRequestFromOperationalRow({
              row: row as DataSubjectRequestOperationalRow,
              tenantExternalKey: input.tenantExternalKey
            })
          )
        );
        const updatedRequests = openRequests.map((request) =>
          applyWorkerDataSubjectRequestStatusUpdate({
            actorName: authority.userName,
            now: nowIso,
            request,
            status: input.requestBody.subjectRequestStatus
          })
        );

        for (const updatedRequest of updatedRequests) {
          await dependencies.upsertOperationalRecord({
            client,
            record: workerDataSubjectRequestRecordWrite({
              occurredAt: nowIso,
              request: updatedRequest
            }),
            tenantUuid
          });
          await dependencies.appendAuditLogEntry({
            action: "data.subject_request.updated",
            authority,
            client,
            createdAt: input.now,
            entityId: updatedRequest.id,
            entityType: "data_subject_request",
            metadata: {
              ...dataSubjectRequestAuditMetadata({
                now: nowIso,
                status: input.requestBody.subjectRequestStatus
              }),
              hardening: true
            },
            request: input.request,
            requestId: input.requestId,
            tenantExternalKey: input.tenantExternalKey,
            tenantUuid
          });
        }

        const evidencePackets = await dependencies.readPolicyReadinessEvidencePacketsInTransaction({
          authority,
          client,
          tenantExternalKey: input.tenantExternalKey,
          tenantUuid
        });

        return {
          openDataSubjectRequests: 0,
          updatedRequestIds: updatedRequests.map((request) => request.id),
          ...evidencePackets
        };
      }
    });
  }

  return {
    createDataExportInPostgres,
    createDataRetentionRunInPostgres,
    createDataSubjectRequestInPostgres,
    createReportExportInPostgres,
    hardenDataGovernanceReadinessInPostgres,
    updateDataSubjectRequestStatusInPostgres
  };
}

const dataSubjectRequestTypes = new Set<DataSubjectRequestType>([
  "access",
  "export",
  "correction",
  "deletion"
]);
