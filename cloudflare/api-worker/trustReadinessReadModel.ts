import type { QueryResultRow } from "pg";
import {
  accessibilityArtifactFromRow,
  buildAccessibilitySummary,
  buildContinuitySummary,
  buildLegalPrivacySummary,
  buildServiceHealthSummary,
  buildSupportSlaSummary,
  checkFromServiceHealthRow,
  continuityBackupFromRow,
  continuityRowFromQueryRow,
  legalDocumentFromRow,
  restoreDrillFromRow,
  supportCaseFromRow,
  type ContinuityRow
} from "./operationalSummaryReadModel";
import {
  buildAuditIntegrityReportFromRows,
  procurementAuditLogReadModelSql,
  type AuditIntegrityReport
} from "./auditReadModel";
import type { PostgresClientLike } from "./postgresTransaction";
import { withWorkerPostgresTransaction } from "./postgresTransaction";
import { nonNegativeInteger } from "./requestPrimitives";

/**
 * Slice S33 extracts trust/readiness read orchestration. Projection helpers
 * stay injected because they are still shared with write-model hardening paths.
 */

export type TrustReadinessReadInput<Config> = {
  audience: string;
  config: Config;
  connectionString: string;
  createPostgresClient(connectionString: string): PostgresClientLike;
  now: Date;
  request: Request;
  tenantExternalKey: string;
};

type TrustReadinessPermission = "enterprise.read" | "reports.export";

type TrustReadinessPacketInput<
  TenantProfile,
  Counts,
  ServiceHealth,
  Continuity,
  SupportSla,
  Accessibility,
  LegalPrivacy,
  LaunchWorkOrderQueue,
  IncidentQueue
> = {
  accessibility: Accessibility;
  auditIntegrity: AuditIntegrityReport;
  continuity: Continuity;
  counts: Counts;
  incidentQueue: IncidentQueue;
  launchWorkOrders: LaunchWorkOrderQueue;
  legalPrivacy: LegalPrivacy;
  serviceHealth: ServiceHealth;
  supportSla: SupportSla;
  tenantExternalKey: string;
  tenantProfile: TenantProfile;
};

export type TrustReadinessReadModelDependencies<
  Config,
  Authority = unknown,
  TenantProfile = unknown,
  Counts = unknown,
  ServiceHealth = unknown,
  Continuity = unknown,
  SupportSla = unknown,
  Accessibility = unknown,
  LegalPrivacy = unknown,
  OrganizationUnit = unknown,
  LaunchPolicy = unknown,
  LaunchWorkOrderRow = unknown,
  LaunchWorkOrder = unknown,
  LaunchWorkOrderQueue = unknown,
  IncidentRow = unknown,
  Incident = unknown,
  IncidentQueue = unknown,
  ProcurementReadinessPacket = unknown,
  SsoReadinessSummary = unknown,
  IdpDirectoryReadinessSummary = unknown,
  TrustEvidencePacket = unknown
> = {
  authorizeWorkerSessionForRoute(input: {
    audience: string;
    client: PostgresClientLike;
    config: Config;
    now: Date;
    permission: TrustReadinessPermission;
    request: Request;
    sessionProof: string;
    tenantExternalKey: string;
    tenantUuid: string;
  }): Promise<Authority>;
  buildEnterpriseIncidentQueueSummary(
    incidents: Incident[],
    tenantExternalKey: string
  ): IncidentQueue;
  buildEnterpriseTrustEvidencePacketFromPostgres(
    input: TrustReadinessPacketInput<
      TenantProfile,
      Counts,
      ServiceHealth,
      Continuity,
      SupportSla,
      Accessibility,
      LegalPrivacy,
      LaunchWorkOrderQueue,
      IncidentQueue
    >
  ): TrustEvidencePacket;
  buildIdpDirectoryReadinessSummaryFromPostgres(input: {
    rows: QueryResultRow[];
    tenantExternalKey: string;
  }): Promise<IdpDirectoryReadinessSummary> | IdpDirectoryReadinessSummary;
  buildLaunchWorkOrderQueueSummary(input: {
    authority: Authority;
    organizationUnits: OrganizationUnit[];
    policy: LaunchPolicy;
    tenantExternalKey: string;
    workOrders: LaunchWorkOrder[];
  }): LaunchWorkOrderQueue;
  buildProcurementReadinessPacket(
    input: TrustReadinessPacketInput<
      TenantProfile,
      Counts,
      ServiceHealth,
      Continuity,
      SupportSla,
      Accessibility,
      LegalPrivacy,
      LaunchWorkOrderQueue,
      IncidentQueue
    >
  ): ProcurementReadinessPacket;
  buildSsoReadinessSummaryFromPostgres(input: {
    activeStaffSessions: number;
    auditSignalsRow: QueryResultRow | undefined;
    mappingRows: QueryResultRow[];
    tenantExternalKey: string;
    tenantProfile: TenantProfile;
  }): SsoReadinessSummary;
  enterpriseIncidentFromRow(row: IncidentRow, tenantExternalKey: string): Incident;
  enterpriseIncidentRowFromQueryRow(row: QueryResultRow): IncidentRow;
  launchOperationsPolicyFromRow(row: QueryResultRow | undefined): LaunchPolicy;
  launchOperationsPolicyReadModelSql: string;
  launchWorkOrderFromRow(row: LaunchWorkOrderRow, tenantExternalKey: string): LaunchWorkOrder;
  launchWorkOrderOrganizationUnitsSql: string;
  launchWorkOrderQueueReadModelSql: string;
  launchWorkOrderRowFromQueryRow(row: QueryResultRow): LaunchWorkOrderRow;
  procurementOperationalCountsFromRows(
    rows: ContinuityRow[],
    identityRow: QueryResultRow | undefined
  ): Counts;
  procurementTenantProfileFromRow(
    row: QueryResultRow | undefined,
    tenantExternalKey: string
  ): TenantProfile;
  requiredSessionProof(request: Request): string;
  serviceName: string;
  tenantExternalKeyToUuid(scope: "enterprise_tenant", tenantExternalKey: string): Promise<string>;
  workerOrganizationUnitFromRow(row: QueryResultRow): OrganizationUnit;
};

export const procurementOperationalRecordTypes = [
  "accessibility_artifact",
  "compliance_policy",
  "continuity_backup",
  "data_export",
  "data_retention_run",
  "data_subject_request",
  "enterprise_incident",
  "idp_directory_event",
  "idp_directory_sync_job",
  "idp_directory_sync_run",
  "launch_readiness",
  "launch_work_order",
  "legal_document",
  "policy_violation",
  "report_export",
  "restore_drill",
  "role_permission",
  "roster_import_issue",
  "roster_sync_run",
  "service_health_check",
  "sso_claim_mapping",
  "support_case"
] as const;

export const idpDirectoryReadinessRecordTypes = [
  "idp_directory_sync_job",
  "idp_directory_sync_run",
  "idp_directory_event"
] as const;

export const procurementTenantProfileSql = `
SELECT external_key, name, settings
FROM enterprise_tenants
WHERE id = $1
  AND deleted_at IS NULL
LIMIT 1
`;

export const ssoReadinessClaimMappingsSql = `
SELECT external_key, status, payload, updated_at
FROM enterprise_operational_records
WHERE tenant_id = $1
  AND record_type = 'sso_claim_mapping'
  AND deleted_at IS NULL
ORDER BY order_index ASC, updated_at DESC, external_key ASC
`;

export const ssoReadinessActiveStaffSessionsSql = `
SELECT COUNT(DISTINCT staff_sessions.id)::int AS active_staff_sessions
FROM enterprise_sessions staff_sessions
JOIN enterprise_users users
  ON users.id = staff_sessions.user_id
  AND users.tenant_id = staff_sessions.tenant_id
  AND users.deleted_at IS NULL
JOIN enterprise_user_roles roles
  ON roles.user_id = users.id
  AND roles.tenant_id = staff_sessions.tenant_id
WHERE staff_sessions.tenant_id = $1
  AND staff_sessions.status = 'active'
  AND staff_sessions.revoked_at IS NULL
  AND staff_sessions.expires_at > now()
  AND users.status = 'active'
  AND users.user_type = 'staff'
  AND roles.role <> 'student'
`;

export const ssoReadinessAuditSignalsSql = `
SELECT
  COUNT(*) FILTER (
    WHERE audit.action = 'session.blocked'
      AND (
        audit.metadata->>'reason' ~* 'sso|identity provider|claim'
        OR audit.metadata->>'blockReason' ~* 'sso|identity provider|claim'
      )
  )::int AS blocked_session_attempts,
  MAX(audit.created_at) FILTER (
    WHERE audit.action = 'sso.claims.evaluated'
  ) AS latest_evaluation_at,
  MAX(audit.created_at) FILTER (
    WHERE audit.action = 'session.created'
      AND audit.metadata->>'source' = 'sso'
  ) AS latest_sso_session_at
FROM enterprise_audit_log audit
WHERE audit.tenant_id = $1
`;

export const idpDirectoryReadinessSql = `
SELECT external_key, record_type, status, title, payload, payload_sha256,
  payload_integrity_version, updated_at
FROM enterprise_operational_records
WHERE tenant_id = $1
  AND record_type = ANY($2::text[])
  AND deleted_at IS NULL
ORDER BY
  CASE record_type
    WHEN 'idp_directory_sync_run' THEN 0
    WHEN 'idp_directory_sync_job' THEN 1
    ELSE 2
  END,
  updated_at DESC,
  external_key ASC
`;

export const procurementOperationalReadModelSql = `
SELECT external_key, record_type, status, title, payload, updated_at
FROM enterprise_operational_records
WHERE tenant_id = $1
  AND record_type = ANY($2::text[])
  AND deleted_at IS NULL
ORDER BY record_type ASC, order_index ASC, updated_at DESC, external_key ASC
`;

export const procurementIdentityCountsSql = `
SELECT
  COUNT(DISTINCT users.id) FILTER (
    WHERE users.user_type = 'staff'
      AND users.status = 'active'
      AND roles.role = 'teacher'
  )::int AS active_teachers,
  COUNT(DISTINCT users.id) FILTER (
    WHERE users.user_type = 'student'
      AND users.status = 'active'
  )::int AS active_students,
  COUNT(DISTINCT users.id) FILTER (
    WHERE users.user_type = 'staff'
      AND users.status = 'deprovisioned'
  )::int AS deprovisioned_teachers,
  (
    SELECT COUNT(*)::int
    FROM enterprise_sessions sessions
    WHERE sessions.tenant_id = $1
      AND sessions.status = 'active'
      AND sessions.revoked_at IS NULL
      AND sessions.expires_at > now()
  ) AS active_sessions,
  (
    SELECT COUNT(*)::int
    FROM enterprise_sessions sessions
    WHERE sessions.tenant_id = $1
      AND sessions.status = 'revoked'
  ) AS revoked_sessions,
  (
    SELECT COUNT(*)::int
    FROM enterprise_access_reviews reviews
    WHERE reviews.tenant_id = $1
      AND reviews.status = 'completed'
      AND reviews.deleted_at IS NULL
  ) AS completed_access_reviews
FROM enterprise_users users
LEFT JOIN enterprise_user_roles roles
  ON roles.user_id = users.id
  AND roles.tenant_id = users.tenant_id
WHERE users.tenant_id = $1
  AND users.deleted_at IS NULL
`;

export function createTrustReadinessReadModel<
  Config,
  Authority,
  TenantProfile,
  Counts,
  ServiceHealth,
  Continuity,
  SupportSla,
  Accessibility,
  LegalPrivacy,
  OrganizationUnit,
  LaunchPolicy,
  LaunchWorkOrderRow,
  LaunchWorkOrder,
  LaunchWorkOrderQueue,
  IncidentRow,
  Incident,
  IncidentQueue,
  ProcurementReadinessPacket,
  SsoReadinessSummary,
  IdpDirectoryReadinessSummary,
  TrustEvidencePacket
>(
  dependencies: TrustReadinessReadModelDependencies<
    Config,
    Authority,
    TenantProfile,
    Counts,
    ServiceHealth,
    Continuity,
    SupportSla,
    Accessibility,
    LegalPrivacy,
    OrganizationUnit,
    LaunchPolicy,
    LaunchWorkOrderRow,
    LaunchWorkOrder,
    LaunchWorkOrderQueue,
    IncidentRow,
    Incident,
    IncidentQueue,
    ProcurementReadinessPacket,
    SsoReadinessSummary,
    IdpDirectoryReadinessSummary,
    TrustEvidencePacket
  >
) {
  async function readProcurementBundle(input: {
    authority: Authority;
    client: PostgresClientLike;
    tenantExternalKey: string;
    tenantUuid: string;
  }): Promise<
    TrustReadinessPacketInput<
      TenantProfile,
      Counts,
      ServiceHealth,
      Continuity,
      SupportSla,
      Accessibility,
      LegalPrivacy,
      LaunchWorkOrderQueue,
      IncidentQueue
    >
  > {
    const tenantResult = await input.client.query(procurementTenantProfileSql, [
      input.tenantUuid
    ]);
    const identityCountsResult = await input.client.query(procurementIdentityCountsSql, [
      input.tenantUuid
    ]);
    const operationalResult = await input.client.query(procurementOperationalReadModelSql, [
      input.tenantUuid,
      [...procurementOperationalRecordTypes]
    ]);
    const organizationUnitsResult = await input.client.query(
      dependencies.launchWorkOrderOrganizationUnitsSql,
      [input.tenantUuid]
    );
    const launchPolicyResult = await input.client.query(
      dependencies.launchOperationsPolicyReadModelSql,
      [input.tenantUuid]
    );
    const launchWorkOrderResult = await input.client.query(
      dependencies.launchWorkOrderQueueReadModelSql,
      [input.tenantUuid]
    );
    const auditResult = await input.client.query(procurementAuditLogReadModelSql, [
      input.tenantUuid
    ]);
    const operationalRows = operationalResult.rows.map(continuityRowFromQueryRow);
    const tenantProfile = dependencies.procurementTenantProfileFromRow(
      tenantResult.rows[0],
      input.tenantExternalKey
    );
    const serviceHealth = buildServiceHealthSummary(
      operationalRows
        .filter((row) => row.record_type === "service_health_check")
        .map((row) => checkFromServiceHealthRow(row, input.tenantExternalKey)),
      input.tenantExternalKey
    ) as ServiceHealth;
    const continuity = buildContinuitySummary({
      backups: operationalRows
        .filter((row) => row.record_type === "continuity_backup")
        .map((row) => continuityBackupFromRow(row, input.tenantExternalKey)),
      restoreDrills: operationalRows
        .filter((row) => row.record_type === "restore_drill")
        .map((row) => restoreDrillFromRow(row, input.tenantExternalKey)),
      tenantExternalKey: input.tenantExternalKey
    }) as Continuity;
    const supportSla = buildSupportSlaSummary(
      operationalRows
        .filter((row) => row.record_type === "support_case")
        .map((row) => supportCaseFromRow(row, input.tenantExternalKey)),
      input.tenantExternalKey
    ) as SupportSla;
    const accessibility = buildAccessibilitySummary(
      operationalRows
        .filter((row) => row.record_type === "accessibility_artifact")
        .map((row) => accessibilityArtifactFromRow(row, input.tenantExternalKey)),
      input.tenantExternalKey
    ) as Accessibility;
    const legalPrivacy = buildLegalPrivacySummary(
      operationalRows
        .filter((row) => row.record_type === "legal_document")
        .map((row) => legalDocumentFromRow(row, input.tenantExternalKey)),
      input.tenantExternalKey
    ) as LegalPrivacy;
    const organizationUnits = organizationUnitsResult.rows.map(
      dependencies.workerOrganizationUnitFromRow
    );
    const launchWorkOrders = dependencies.buildLaunchWorkOrderQueueSummary({
      authority: input.authority,
      organizationUnits,
      policy: dependencies.launchOperationsPolicyFromRow(launchPolicyResult.rows[0]),
      tenantExternalKey: input.tenantExternalKey,
      workOrders: launchWorkOrderResult.rows.map((row) =>
        dependencies.launchWorkOrderFromRow(
          dependencies.launchWorkOrderRowFromQueryRow(row),
          input.tenantExternalKey
        )
      )
    });
    const incidentQueue = dependencies.buildEnterpriseIncidentQueueSummary(
      operationalRows
        .filter((row) => row.record_type === "enterprise_incident")
        .map((row) =>
          dependencies.enterpriseIncidentFromRow(
            dependencies.enterpriseIncidentRowFromQueryRow(row),
            input.tenantExternalKey
          )
        ),
      input.tenantExternalKey
    );
    const auditIntegrity = await buildAuditIntegrityReportFromRows(
      auditResult.rows,
      input.tenantExternalKey
    );

    return {
      accessibility,
      auditIntegrity,
      continuity,
      counts: dependencies.procurementOperationalCountsFromRows(
        operationalRows,
        identityCountsResult.rows[0]
      ),
      incidentQueue,
      launchWorkOrders,
      legalPrivacy,
      serviceHealth,
      supportSla,
      tenantExternalKey: input.tenantExternalKey,
      tenantProfile
    };
  }

  async function readProcurementReadinessFromPostgres(
    input: TrustReadinessReadInput<Config>
  ): Promise<ProcurementReadinessPacket> {
    const sessionProof = dependencies.requiredSessionProof(input.request);
    const tenantUuid = await dependencies.tenantExternalKeyToUuid(
      "enterprise_tenant",
      input.tenantExternalKey
    );

    return withWorkerPostgresTransaction({
      serviceName: dependencies.serviceName,
      clientEndError: "procurement_readiness_read_model_client_end_failed",
      connectionString: input.connectionString,
      createPostgresClient: input.createPostgresClient,
      rollbackError: "procurement_readiness_read_model_rollback_failed",
      run: async (client) => {
        await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenantUuid]);
        const authority = await dependencies.authorizeWorkerSessionForRoute({
          audience: input.audience,
          client,
          config: input.config,
          now: input.now,
          permission: "enterprise.read",
          request: input.request,
          sessionProof,
          tenantExternalKey: input.tenantExternalKey,
          tenantUuid
        });

        return dependencies.buildProcurementReadinessPacket(
          await readProcurementBundle({
            authority,
            client,
            tenantExternalKey: input.tenantExternalKey,
            tenantUuid
          })
        );
      }
    });
  }

  async function readSsoReadinessFromPostgres(
    input: TrustReadinessReadInput<Config>
  ): Promise<SsoReadinessSummary> {
    const sessionProof = dependencies.requiredSessionProof(input.request);
    const tenantUuid = await dependencies.tenantExternalKeyToUuid(
      "enterprise_tenant",
      input.tenantExternalKey
    );

    return withWorkerPostgresTransaction({
      serviceName: dependencies.serviceName,
      clientEndError: "sso_readiness_read_model_client_end_failed",
      connectionString: input.connectionString,
      createPostgresClient: input.createPostgresClient,
      rollbackError: "sso_readiness_read_model_rollback_failed",
      run: async (client) => {
        await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenantUuid]);
        await dependencies.authorizeWorkerSessionForRoute({
          audience: input.audience,
          client,
          config: input.config,
          now: input.now,
          permission: "enterprise.read",
          request: input.request,
          sessionProof,
          tenantExternalKey: input.tenantExternalKey,
          tenantUuid
        });

        const tenantResult = await client.query(procurementTenantProfileSql, [tenantUuid]);
        const mappingsResult = await client.query(ssoReadinessClaimMappingsSql, [tenantUuid]);
        const activeStaffSessionsResult = await client.query(
          ssoReadinessActiveStaffSessionsSql,
          [tenantUuid]
        );
        const auditSignalsResult = await client.query(ssoReadinessAuditSignalsSql, [tenantUuid]);
        const tenantProfile = dependencies.procurementTenantProfileFromRow(
          tenantResult.rows[0],
          input.tenantExternalKey
        );

        return dependencies.buildSsoReadinessSummaryFromPostgres({
          activeStaffSessions: nonNegativeInteger(
            activeStaffSessionsResult.rows[0]?.active_staff_sessions,
            0
          ),
          auditSignalsRow: auditSignalsResult.rows[0],
          mappingRows: mappingsResult.rows,
          tenantExternalKey: input.tenantExternalKey,
          tenantProfile
        });
      }
    });
  }

  async function readIdpDirectoryReadinessFromPostgres(
    input: TrustReadinessReadInput<Config>
  ): Promise<IdpDirectoryReadinessSummary> {
    const sessionProof = dependencies.requiredSessionProof(input.request);
    const tenantUuid = await dependencies.tenantExternalKeyToUuid(
      "enterprise_tenant",
      input.tenantExternalKey
    );

    return withWorkerPostgresTransaction({
      serviceName: dependencies.serviceName,
      clientEndError: "idp_directory_readiness_read_model_client_end_failed",
      connectionString: input.connectionString,
      createPostgresClient: input.createPostgresClient,
      rollbackError: "idp_directory_readiness_read_model_rollback_failed",
      run: async (client) => {
        await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenantUuid]);
        await dependencies.authorizeWorkerSessionForRoute({
          audience: input.audience,
          client,
          config: input.config,
          now: input.now,
          permission: "enterprise.read",
          request: input.request,
          sessionProof,
          tenantExternalKey: input.tenantExternalKey,
          tenantUuid
        });

        const idpDirectoryResult = await client.query(idpDirectoryReadinessSql, [
          tenantUuid,
          [...idpDirectoryReadinessRecordTypes]
        ]);

        return dependencies.buildIdpDirectoryReadinessSummaryFromPostgres({
          rows: idpDirectoryResult.rows,
          tenantExternalKey: input.tenantExternalKey
        });
      }
    });
  }

  async function readTrustEvidenceFromPostgres(
    input: TrustReadinessReadInput<Config>
  ): Promise<TrustEvidencePacket> {
    const sessionProof = dependencies.requiredSessionProof(input.request);
    const tenantUuid = await dependencies.tenantExternalKeyToUuid(
      "enterprise_tenant",
      input.tenantExternalKey
    );

    return withWorkerPostgresTransaction({
      serviceName: dependencies.serviceName,
      clientEndError: "trust_evidence_read_model_client_end_failed",
      connectionString: input.connectionString,
      createPostgresClient: input.createPostgresClient,
      rollbackError: "trust_evidence_read_model_rollback_failed",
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

        return dependencies.buildEnterpriseTrustEvidencePacketFromPostgres(
          await readProcurementBundle({
            authority,
            client,
            tenantExternalKey: input.tenantExternalKey,
            tenantUuid
          })
        );
      }
    });
  }

  return {
    readIdpDirectoryReadinessFromPostgres,
    readProcurementReadinessFromPostgres,
    readSsoReadinessFromPostgres,
    readTrustEvidenceFromPostgres
  };
}
