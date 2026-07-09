import type { QueryResultRow } from "pg";
import type { PostgresClientLike } from "./postgresTransaction";
import { withWorkerPostgresTransaction } from "./postgresTransaction";

/**
 * Slice S34 extracts queue read orchestration. SQL constants remain exported
 * because adjacent hardening/write factories still share these bounded reads.
 */

export type QueueReadModelInput<Config> = {
  audience: string;
  config: Config;
  connectionString: string;
  createPostgresClient(connectionString: string): PostgresClientLike;
  now: Date;
  request: Request;
  tenantExternalKey: string;
};

type QueueReadModelPermission =
  | "approval.review"
  | "assignment.lms_sync"
  | "implementation.manage";

export type QueueReadModelDependencies<
  Config,
  Authority = unknown,
  LmsSyncRunRow = unknown,
  LmsSyncRun = unknown,
  LmsSyncQueueSummary = unknown,
  OrganizationUnit = unknown,
  LaunchPolicy = unknown,
  LaunchWorkOrderRow = unknown,
  LaunchWorkOrder = unknown,
  LaunchWorkOrderQueueSummary = unknown,
  IncidentRow = unknown,
  Incident = unknown,
  IncidentQueueSummary = unknown,
  ReviewTaskRow = unknown,
  ReviewTask = unknown,
  ReviewTaskQueueSummary = unknown
> = {
  authorizeWorkerSessionForRoute(input: {
    audience: string;
    client: PostgresClientLike;
    config: Config;
    now: Date;
    permission: QueueReadModelPermission;
    request: Request;
    sessionProof: string;
    tenantExternalKey: string;
    tenantUuid: string;
  }): Promise<Authority>;
  buildEnterpriseIncidentQueueSummary(
    incidents: Incident[],
    tenantExternalKey: string
  ): IncidentQueueSummary;
  buildLaunchWorkOrderQueueSummary(input: {
    authority: Authority;
    organizationUnits: OrganizationUnit[];
    policy: LaunchPolicy;
    tenantExternalKey: string;
    workOrders: LaunchWorkOrder[];
  }): LaunchWorkOrderQueueSummary;
  buildLmsSyncQueueSummary(
    runs: LmsSyncRun[],
    tenantExternalKey: string
  ): LmsSyncQueueSummary;
  buildReviewTaskQueueSummary(
    tasks: ReviewTask[],
    tenantExternalKey: string
  ): ReviewTaskQueueSummary;
  enterpriseIncidentFromRow(row: IncidentRow, tenantExternalKey: string): Incident;
  enterpriseIncidentRowFromQueryRow(row: QueryResultRow): IncidentRow;
  launchOperationsPolicyFromRow(row: QueryResultRow | undefined): LaunchPolicy;
  launchOperationsPolicyReadModelSql: string;
  launchWorkOrderFromRow(row: LaunchWorkOrderRow, tenantExternalKey: string): LaunchWorkOrder;
  launchWorkOrderOrganizationUnitsSql: string;
  launchWorkOrderRowFromQueryRow(row: QueryResultRow): LaunchWorkOrderRow;
  lmsSyncRunFromRow(row: LmsSyncRunRow, tenantExternalKey: string): LmsSyncRun;
  lmsSyncRunRowFromQueryRow(row: QueryResultRow): LmsSyncRunRow;
  requiredSessionProof(request: Request): string;
  reviewTaskFromRow(row: ReviewTaskRow, tenantExternalKey: string): ReviewTask;
  reviewTaskRowFromQueryRow(row: QueryResultRow): ReviewTaskRow;
  serviceName: string;
  tenantExternalKeyToUuid(scope: "enterprise_tenant", tenantExternalKey: string): Promise<string>;
  workerOrganizationUnitFromRow(row: QueryResultRow): OrganizationUnit;
};

export const lmsSyncQueueReadModelSql = `
SELECT external_key, status, title, payload, updated_at
FROM enterprise_operational_records
WHERE tenant_id = $1
  AND record_type = 'lms_sync_run'
  AND deleted_at IS NULL
ORDER BY order_index ASC, updated_at DESC, external_key ASC
`;

export const launchWorkOrderQueueReadModelSql = `
SELECT records.external_key, records.status, records.title, records.payload,
  records.updated_at, org.external_key AS organization_unit_external_key,
  org.name AS organization_unit_name
FROM enterprise_operational_records records
LEFT JOIN enterprise_organization_units org
  ON org.id = records.organization_unit_id
  AND org.tenant_id = records.tenant_id
WHERE records.tenant_id = $1
  AND records.record_type = 'launch_work_order'
  AND records.deleted_at IS NULL
ORDER BY records.order_index ASC, records.updated_at DESC, records.external_key ASC
`;

export const incidentQueueReadModelSql = `
SELECT external_key, status, title, payload, updated_at
FROM enterprise_operational_records
WHERE tenant_id = $1
  AND record_type = 'enterprise_incident'
  AND deleted_at IS NULL
ORDER BY updated_at DESC, external_key ASC
`;

export const reviewTaskQueueReadModelSql = `
SELECT external_key, status, title, payload, updated_at
FROM enterprise_operational_records
WHERE tenant_id = $1
  AND record_type = 'review_task'
  AND deleted_at IS NULL
ORDER BY updated_at DESC, external_key ASC
`;

export function createQueueReadModel<
  Config,
  Authority,
  LmsSyncRunRow,
  LmsSyncRun,
  LmsSyncQueueSummary,
  OrganizationUnit,
  LaunchPolicy,
  LaunchWorkOrderRow,
  LaunchWorkOrder,
  LaunchWorkOrderQueueSummary,
  IncidentRow,
  Incident,
  IncidentQueueSummary,
  ReviewTaskRow,
  ReviewTask,
  ReviewTaskQueueSummary
>(
  dependencies: QueueReadModelDependencies<
    Config,
    Authority,
    LmsSyncRunRow,
    LmsSyncRun,
    LmsSyncQueueSummary,
    OrganizationUnit,
    LaunchPolicy,
    LaunchWorkOrderRow,
    LaunchWorkOrder,
    LaunchWorkOrderQueueSummary,
    IncidentRow,
    Incident,
    IncidentQueueSummary,
    ReviewTaskRow,
    ReviewTask,
    ReviewTaskQueueSummary
  >
) {
  async function readLmsSyncQueueFromPostgres(
    input: QueueReadModelInput<Config>
  ): Promise<LmsSyncQueueSummary> {
    const sessionProof = dependencies.requiredSessionProof(input.request);
    const tenantUuid = await dependencies.tenantExternalKeyToUuid(
      "enterprise_tenant",
      input.tenantExternalKey
    );

    return withWorkerPostgresTransaction({
      serviceName: dependencies.serviceName,
      clientEndError: "lms_sync_queue_read_model_client_end_failed",
      connectionString: input.connectionString,
      createPostgresClient: input.createPostgresClient,
      rollbackError: "lms_sync_queue_read_model_rollback_failed",
      run: async (client) => {
        await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenantUuid]);
        await dependencies.authorizeWorkerSessionForRoute({
          audience: input.audience,
          client,
          config: input.config,
          now: input.now,
          permission: "assignment.lms_sync",
          request: input.request,
          sessionProof,
          tenantExternalKey: input.tenantExternalKey,
          tenantUuid
        });

        const result = await client.query(lmsSyncQueueReadModelSql, [tenantUuid]);

        return dependencies.buildLmsSyncQueueSummary(
          result.rows.map((row) =>
            dependencies.lmsSyncRunFromRow(
              dependencies.lmsSyncRunRowFromQueryRow(row),
              input.tenantExternalKey
            )
          ),
          input.tenantExternalKey
        );
      }
    });
  }

  async function readLaunchWorkOrderQueueFromPostgres(
    input: QueueReadModelInput<Config>
  ): Promise<LaunchWorkOrderQueueSummary> {
    const sessionProof = dependencies.requiredSessionProof(input.request);
    const tenantUuid = await dependencies.tenantExternalKeyToUuid(
      "enterprise_tenant",
      input.tenantExternalKey
    );

    return withWorkerPostgresTransaction({
      serviceName: dependencies.serviceName,
      clientEndError: "launch_work_order_queue_read_model_client_end_failed",
      connectionString: input.connectionString,
      createPostgresClient: input.createPostgresClient,
      rollbackError: "launch_work_order_queue_read_model_rollback_failed",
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

        const organizationUnitResult = await client.query(
          dependencies.launchWorkOrderOrganizationUnitsSql,
          [tenantUuid]
        );
        const policyResult = await client.query(
          dependencies.launchOperationsPolicyReadModelSql,
          [tenantUuid]
        );
        const workOrderResult = await client.query(launchWorkOrderQueueReadModelSql, [
          tenantUuid
        ]);

        return dependencies.buildLaunchWorkOrderQueueSummary({
          authority,
          organizationUnits: organizationUnitResult.rows.map(
            dependencies.workerOrganizationUnitFromRow
          ),
          policy: dependencies.launchOperationsPolicyFromRow(policyResult.rows[0]),
          tenantExternalKey: input.tenantExternalKey,
          workOrders: workOrderResult.rows.map((row) =>
            dependencies.launchWorkOrderFromRow(
              dependencies.launchWorkOrderRowFromQueryRow(row),
              input.tenantExternalKey
            )
          )
        });
      }
    });
  }

  async function readEnterpriseIncidentQueueFromPostgres(
    input: QueueReadModelInput<Config>
  ): Promise<IncidentQueueSummary> {
    const sessionProof = dependencies.requiredSessionProof(input.request);
    const tenantUuid = await dependencies.tenantExternalKeyToUuid(
      "enterprise_tenant",
      input.tenantExternalKey
    );

    return withWorkerPostgresTransaction({
      serviceName: dependencies.serviceName,
      clientEndError: "incident_queue_read_model_client_end_failed",
      connectionString: input.connectionString,
      createPostgresClient: input.createPostgresClient,
      rollbackError: "incident_queue_read_model_rollback_failed",
      run: async (client) => {
        await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenantUuid]);
        await dependencies.authorizeWorkerSessionForRoute({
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

        const result = await client.query(incidentQueueReadModelSql, [tenantUuid]);

        return dependencies.buildEnterpriseIncidentQueueSummary(
          result.rows.map((row) =>
            dependencies.enterpriseIncidentFromRow(
              dependencies.enterpriseIncidentRowFromQueryRow(row),
              input.tenantExternalKey
            )
          ),
          input.tenantExternalKey
        );
      }
    });
  }

  async function readReviewTaskQueueFromPostgres(
    input: QueueReadModelInput<Config>
  ): Promise<ReviewTaskQueueSummary> {
    const sessionProof = dependencies.requiredSessionProof(input.request);
    const tenantUuid = await dependencies.tenantExternalKeyToUuid(
      "enterprise_tenant",
      input.tenantExternalKey
    );

    return withWorkerPostgresTransaction({
      serviceName: dependencies.serviceName,
      clientEndError: "review_task_queue_read_model_client_end_failed",
      connectionString: input.connectionString,
      createPostgresClient: input.createPostgresClient,
      rollbackError: "review_task_queue_read_model_rollback_failed",
      run: async (client) => {
        await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenantUuid]);
        await dependencies.authorizeWorkerSessionForRoute({
          audience: input.audience,
          client,
          config: input.config,
          now: input.now,
          permission: "approval.review",
          request: input.request,
          sessionProof,
          tenantExternalKey: input.tenantExternalKey,
          tenantUuid
        });

        const result = await client.query(reviewTaskQueueReadModelSql, [tenantUuid]);

        return dependencies.buildReviewTaskQueueSummary(
          result.rows.map((row) =>
            dependencies.reviewTaskFromRow(
              dependencies.reviewTaskRowFromQueryRow(row),
              input.tenantExternalKey
            )
          ),
          input.tenantExternalKey
        );
      }
    });
  }

  return {
    readEnterpriseIncidentQueueFromPostgres,
    readLaunchWorkOrderQueueFromPostgres,
    readLmsSyncQueueFromPostgres,
    readReviewTaskQueueFromPostgres
  };
}
