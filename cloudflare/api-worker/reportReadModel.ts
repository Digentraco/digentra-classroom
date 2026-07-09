import type { QueryResultRow } from "pg";
import type { PostgresClientLike } from "./postgresTransaction";
import { withWorkerPostgresTransaction } from "./postgresTransaction";

export const generatedResourcesReadModelSql = `
SELECT resources.id::text AS id,
  tenants.external_key AS tenant_external_key,
  resources.external_key,
  resources.title,
  resources.resource_type,
  resources.subject,
  resources.grade_level,
  resources.input,
  resources.content,
  resources.governance,
  resources.created_at,
  resources.updated_at
FROM enterprise_resources resources
JOIN enterprise_tenants tenants
  ON tenants.id = resources.tenant_id
  AND tenants.deleted_at IS NULL
WHERE resources.tenant_id = $1
  AND resources.deleted_at IS NULL
  AND resources.content->>'source' = 'runtime:generation'
ORDER BY resources.created_at DESC, resources.title ASC
LIMIT $2
`;

export type ReportReadInput<Config> = {
  audience: string;
  config: Config;
  connectionString: string;
  createPostgresClient(connectionString: string): PostgresClientLike;
  now: Date;
  request: Request;
  tenantExternalKey: string;
};

export type GeneratedResourcesReadInput<Config> = ReportReadInput<Config> & {
  limit: number;
};

export type UsageReportReadInput<Config> = ReportReadInput<Config> & {
  periodEnd: string;
  periodStart: string;
};

type ReportReadPermission = "analytics.read" | "resource.generate";

export type UsageReportRowsInput = {
  actionActivityRows: QueryResultRow[];
  analyticsRow: QueryResultRow | undefined;
  auditCountRow: QueryResultRow | undefined;
  blockedPlanEventsCountRow: QueryResultRow | undefined;
  openPolicyViolationsCountRow: QueryResultRow | undefined;
  periodEnd: string;
  periodStart: string;
  planLimitRows: QueryResultRow[];
  planUsageRow: QueryResultRow | undefined;
  policyViolationRows: QueryResultRow[];
  recentAuditRows: QueryResultRow[];
  roleActivityRows: QueryResultRow[];
  tenantExternalKey: string;
};

export type ReportReadModelDependencies<Config, GeneratedResource, UsageReport> = {
  analyticsReadModelSql: string;
  authorizeWorkerSessionForRoute(input: {
    audience: string;
    client: PostgresClientLike;
    config: Config;
    now: Date;
    permission: ReportReadPermission;
    request: Request;
    sessionProof: string;
    tenantExternalKey: string;
    tenantUuid: string;
  }): Promise<unknown>;
  generatedResourceFromRow(
    row: QueryResultRow,
    tenantExternalKey: string
  ): GeneratedResource;
  requiredSessionProof(request: Request): string;
  serviceName: string;
  tenantExternalKeyToUuid(
    scope: "enterprise_tenant",
    tenantExternalKey: string
  ): Promise<string>;
  usageReportAuditActionActivitySql: string;
  usageReportAuditCountSql: string;
  usageReportAuditRoleActivitySql: string;
  usageReportBlockedPlanEventsCountSql: string;
  usageReportFromRows(input: UsageReportRowsInput): UsageReport | Promise<UsageReport>;
  usageReportOpenPolicyViolationsCountSql: string;
  usageReportPlanUsageSql: string;
  usageReportRecentAuditSql: string;
  usageReportRecentPlanLimitEventsSql: string;
  usageReportRecentPolicyViolationsSql: string;
};

export function createReportReadModel<Config, GeneratedResource, UsageReport>(
  dependencies: ReportReadModelDependencies<Config, GeneratedResource, UsageReport>
) {
  async function readGeneratedResourcesFromPostgres(
    input: GeneratedResourcesReadInput<Config>
  ): Promise<GeneratedResource[]> {
    const sessionProof = dependencies.requiredSessionProof(input.request);
    const tenantUuid = await dependencies.tenantExternalKeyToUuid(
      "enterprise_tenant",
      input.tenantExternalKey
    );

    return withWorkerPostgresTransaction({
      serviceName: dependencies.serviceName,
      clientEndError: "generated_resources_read_model_client_end_failed",
      connectionString: input.connectionString,
      createPostgresClient: input.createPostgresClient,
      rollbackError: "generated_resources_read_model_rollback_failed",
      run: async (client) => {
        await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenantUuid]);
        await dependencies.authorizeWorkerSessionForRoute({
          audience: input.audience,
          client,
          config: input.config,
          now: input.now,
          permission: "resource.generate",
          request: input.request,
          sessionProof,
          tenantExternalKey: input.tenantExternalKey,
          tenantUuid
        });

        const result = await client.query(generatedResourcesReadModelSql, [
          tenantUuid,
          input.limit
        ]);

        return result.rows.map((row) =>
          dependencies.generatedResourceFromRow(row, input.tenantExternalKey)
        );
      }
    });
  }

  async function readUsageReportFromPostgres(
    input: UsageReportReadInput<Config>
  ): Promise<UsageReport> {
    const sessionProof = dependencies.requiredSessionProof(input.request);
    const tenantUuid = await dependencies.tenantExternalKeyToUuid(
      "enterprise_tenant",
      input.tenantExternalKey
    );

    return withWorkerPostgresTransaction({
      serviceName: dependencies.serviceName,
      clientEndError: "usage_report_read_model_client_end_failed",
      connectionString: input.connectionString,
      createPostgresClient: input.createPostgresClient,
      rollbackError: "usage_report_read_model_rollback_failed",
      run: async (client) => {
        await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenantUuid]);
        await dependencies.authorizeWorkerSessionForRoute({
          audience: input.audience,
          client,
          config: input.config,
          now: input.now,
          permission: "analytics.read",
          request: input.request,
          sessionProof,
          tenantExternalKey: input.tenantExternalKey,
          tenantUuid
        });

        const periodValues = [tenantUuid, input.periodStart, input.periodEnd] as const;
        const analyticsResult = await client.query(dependencies.analyticsReadModelSql, [
          tenantUuid
        ]);
        const planUsageResult = await client.query(dependencies.usageReportPlanUsageSql, [
          tenantUuid
        ]);
        const auditCountResult = await client.query(
          dependencies.usageReportAuditCountSql,
          periodValues
        );
        const actionActivityResult = await client.query(
          dependencies.usageReportAuditActionActivitySql,
          periodValues
        );
        const roleActivityResult = await client.query(
          dependencies.usageReportAuditRoleActivitySql,
          periodValues
        );
        const recentAuditResult = await client.query(
          dependencies.usageReportRecentAuditSql,
          periodValues
        );
        const blockedPlanEventsCountResult = await client.query(
          dependencies.usageReportBlockedPlanEventsCountSql,
          periodValues
        );
        const planLimitResult = await client.query(
          dependencies.usageReportRecentPlanLimitEventsSql,
          periodValues
        );
        const openPolicyViolationsCountResult = await client.query(
          dependencies.usageReportOpenPolicyViolationsCountSql,
          periodValues
        );
        const policyViolationResult = await client.query(
          dependencies.usageReportRecentPolicyViolationsSql,
          periodValues
        );

        return dependencies.usageReportFromRows({
          actionActivityRows: actionActivityResult.rows,
          analyticsRow: analyticsResult.rows[0],
          auditCountRow: auditCountResult.rows[0],
          blockedPlanEventsCountRow: blockedPlanEventsCountResult.rows[0],
          openPolicyViolationsCountRow: openPolicyViolationsCountResult.rows[0],
          periodEnd: input.periodEnd,
          periodStart: input.periodStart,
          planLimitRows: planLimitResult.rows,
          planUsageRow: planUsageResult.rows[0],
          policyViolationRows: policyViolationResult.rows,
          recentAuditRows: recentAuditResult.rows,
          roleActivityRows: roleActivityResult.rows,
          tenantExternalKey: input.tenantExternalKey
        });
      }
    });
  }

  return {
    readGeneratedResourcesFromPostgres,
    readUsageReportFromPostgres
  };
}
