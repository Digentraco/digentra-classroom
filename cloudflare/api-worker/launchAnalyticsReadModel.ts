import type { QueryResultRow } from "pg";
import type { PostgresClientLike } from "./postgresTransaction";
import { withWorkerPostgresTransaction } from "./postgresTransaction";

/**
 * Slice S37 extracts launch/analytics read orchestration. SQL strings and
 * primitive projections stay injected because launch write models still share
 * several bounded read queries while the monolith split proceeds.
 */

export type LaunchAnalyticsReadInput<Config> = {
  audience: string;
  config: Config;
  connectionString: string;
  createPostgresClient(connectionString: string): PostgresClientLike;
  now: Date;
  request: Request;
  tenantExternalKey: string;
};

export type GeneratedLaunchAnalyticsReadInput<Config> =
  LaunchAnalyticsReadInput<Config> & {
    generatedAt: Date;
  };

export type RenewalEvidenceReadInput<Config> =
  GeneratedLaunchAnalyticsReadInput<Config> & {
    periodEnd: string;
    periodStart: string;
  };

type LaunchAnalyticsReadPermission =
  | "analytics.read"
  | "implementation.manage"
  | "reports.export";

type UsageReportRowsInput = {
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

type RiskRegisterInput<
  AiSafetyEvaluation,
  LaunchPolicy,
  OperationalRow,
  TenantProfile
> = {
  aiSafetyEvaluations: AiSafetyEvaluation[];
  generatedAt: string;
  operationalRows: OperationalRow[];
  policy: LaunchPolicy;
  tenantExternalKey: string;
  tenantProfile: TenantProfile;
};

type LaunchEvidencePacketInput<
  AiSafetyEvaluation,
  AuditIntegrityReport,
  AuditLogEntry,
  LaunchReadinessReport,
  LaunchWorkOrder,
  OperationalRow,
  RiskRegister,
  TenantProfile
> = {
  aiSafetyEvaluations: AiSafetyEvaluation[];
  auditIntegrity: AuditIntegrityReport;
  auditLog: AuditLogEntry[];
  generatedAt: string;
  launchWorkOrders: LaunchWorkOrder[];
  operationalRows: OperationalRow[];
  readiness: LaunchReadinessReport;
  riskRegister: RiskRegister;
  tenantExternalKey: string;
  tenantProfile: TenantProfile;
};

type DistrictLaunchConsoleInput<
  AiSafetyEvaluation,
  DistrictLaunchAssignment,
  DistrictLaunchClassroom,
  DistrictLaunchUnit,
  LaunchReadinessReport,
  PlanUsage,
  ReviewTask,
  TenantProfile
> = {
  aiSafetyEvaluations: AiSafetyEvaluation[];
  assignments: DistrictLaunchAssignment[];
  classrooms: DistrictLaunchClassroom[];
  generatedAt: string;
  planUsage: PlanUsage;
  readiness: LaunchReadinessReport;
  reviewTasks: ReviewTask[];
  tenantExternalKey: string;
  tenantProfile: TenantProfile;
  units: DistrictLaunchUnit[];
};

type RenewalEvidencePacketInput<
  AuditIntegrityReport,
  AuditLogEntry,
  CustomerSuccessPlan,
  LaunchReadinessReport,
  PolicyRemediationEvidence,
  RiskRegister,
  TenantProfile,
  UsageReport
> = {
  auditIntegrity: AuditIntegrityReport;
  auditLog: AuditLogEntry[];
  customerSuccessPlan: CustomerSuccessPlan;
  generatedAt: string;
  launchReadiness: LaunchReadinessReport;
  policyRemediationEvidence: PolicyRemediationEvidence;
  riskRegister: RiskRegister;
  tenantExternalKey: string;
  tenantProfile: TenantProfile;
  usageReport: UsageReport;
};

export type LaunchAnalyticsReadModelDependencies<
  Config,
  Authority = unknown,
  AnalyticsRow = unknown,
  Analytics = unknown,
  ImplementationReadinessRow = unknown,
  LaunchReadinessReport = unknown,
  TenantProfile = unknown,
  LaunchPolicy = unknown,
  OperationalRow extends { record_type?: string | null } = { record_type?: string | null },
  LaunchWorkOrderRow = unknown,
  LaunchWorkOrder = unknown,
  AuditIntegrityReport = unknown,
  AuditLogEntry = unknown,
  AiSafetyEvaluationRow = unknown,
  AiSafetyEvaluation = unknown,
  RiskRegister = unknown,
  WorkerLaunchEvidencePacket = unknown,
  DistrictLaunchClassroom extends {
    id: string;
    organizationUnitId?: string;
  } = { id: string; organizationUnitId?: string },
  DistrictLaunchAssignment = unknown,
  DistrictLaunchUnit = unknown,
  PlanUsage = unknown,
  ReviewTaskRow = unknown,
  ReviewTask = unknown,
  WorkerDistrictLaunchConsole = unknown,
  UsageOperationalRecordRow = unknown,
  UsageReport = unknown,
  PolicyViolation = unknown,
  PolicyRemediationEvidence = unknown,
  CustomerSuccessPlan = unknown,
  WorkerRenewalEvidencePacket = unknown
> = {
  aiSafetyEvaluationFromRow(
    row: AiSafetyEvaluationRow,
    tenantExternalKey: string
  ): AiSafetyEvaluation;
  aiSafetyEvaluationRowFromQueryRow(row: QueryResultRow): AiSafetyEvaluationRow;
  aiSafetyEvaluationsReadModelSql: string;
  analyticsFromRow(row: AnalyticsRow): Analytics | Promise<Analytics>;
  analyticsReadModelSql: string;
  analyticsRowFromQueryRow(row: QueryResultRow): AnalyticsRow;
  auditLogEntriesFromRows(rows: QueryResultRow[], tenantExternalKey: string): AuditLogEntry[];
  auditLogIntegrityReadModelSql: string;
  authorizeWorkerSessionForRoute(input: {
    audience: string;
    client: PostgresClientLike;
    config: Config;
    now: Date;
    permission: LaunchAnalyticsReadPermission;
    request: Request;
    sessionProof: string;
    tenantExternalKey: string;
    tenantUuid: string;
  }): Promise<Authority>;
  buildAuditIntegrityReportFromRows(
    rows: QueryResultRow[],
    tenantExternalKey: string
  ): AuditIntegrityReport | Promise<AuditIntegrityReport>;
  buildWorkerDistrictLaunchConsole(
    input: DistrictLaunchConsoleInput<
      AiSafetyEvaluation,
      DistrictLaunchAssignment,
      DistrictLaunchClassroom,
      DistrictLaunchUnit,
      LaunchReadinessReport,
      PlanUsage,
      ReviewTask,
      TenantProfile
    >
  ): WorkerDistrictLaunchConsole;
  buildWorkerLaunchEvidencePacket(
    input: LaunchEvidencePacketInput<
      AiSafetyEvaluation,
      AuditIntegrityReport,
      AuditLogEntry,
      LaunchReadinessReport,
      LaunchWorkOrder,
      OperationalRow,
      RiskRegister,
      TenantProfile
    >
  ): WorkerLaunchEvidencePacket;
  buildWorkerPolicyRemediationEvidence(
    policyViolations: PolicyViolation[],
    launchWorkOrders: LaunchWorkOrder[]
  ): PolicyRemediationEvidence;
  buildWorkerRenewalEvidencePacket(
    input: RenewalEvidencePacketInput<
      AuditIntegrityReport,
      AuditLogEntry,
      CustomerSuccessPlan,
      LaunchReadinessReport,
      PolicyRemediationEvidence,
      RiskRegister,
      TenantProfile,
      UsageReport
    >
  ): WorkerRenewalEvidencePacket;
  buildWorkerRiskRegister(
    input: RiskRegisterInput<AiSafetyEvaluation, LaunchPolicy, OperationalRow, TenantProfile>
  ): RiskRegister | Promise<RiskRegister>;
  customerSuccessPlanFromRow(
    row: UsageOperationalRecordRow,
    tenantExternalKey: string
  ): CustomerSuccessPlan | Promise<CustomerSuccessPlan>;
  districtLaunchAssignmentFromRow(
    row: QueryResultRow,
    classroomOrganizationUnitById: Map<string, string | undefined>
  ): DistrictLaunchAssignment;
  districtLaunchClassroomFromRow(row: QueryResultRow): DistrictLaunchClassroom;
  districtLaunchClassroomsSql: string;
  districtLaunchOrganizationUnitsSql: string;
  districtLaunchUnitFromRow(row: QueryResultRow): DistrictLaunchUnit;
  implementationReadinessFromRow(
    row: ImplementationReadinessRow | undefined
  ): LaunchReadinessReport | Promise<LaunchReadinessReport>;
  implementationReadinessReadModelSql: string;
  implementationReadinessRowFromQueryRow(row: QueryResultRow): ImplementationReadinessRow;
  launchEvidenceOperationalRecordTypes: readonly string[];
  launchEvidenceTenantProfileFromRow(
    row: QueryResultRow | undefined,
    tenantExternalKey: string
  ): TenantProfile;
  launchEvidenceTenantProfileSql: string;
  launchOperationsPolicyFromRow(row: QueryResultRow | undefined): LaunchPolicy;
  launchOperationsPolicyReadModelSql: string;
  launchWorkOrderFromRow(row: LaunchWorkOrderRow, tenantExternalKey: string): LaunchWorkOrder;
  launchWorkOrderQueueReadModelSql: string;
  launchWorkOrderRowFromQueryRow(row: QueryResultRow): LaunchWorkOrderRow;
  planUsageFromRow(
    row: UsageOperationalRecordRow,
    tenantExternalKey: string
  ): PlanUsage | Promise<PlanUsage>;
  policyViolationFromRow(
    row: OperationalRow,
    tenantExternalKey: string
  ): PolicyViolation | Promise<PolicyViolation>;
  progressAnalyticsAssignmentsReadModelSql: string;
  renewalEvidenceCustomerSuccessPlanSql: string;
  renewalEvidenceOperationalRecordTypes: readonly string[];
  requiredSessionProof(request: Request): string;
  reviewTaskFromRow(row: ReviewTaskRow, tenantExternalKey: string): ReviewTask;
  reviewTaskQueueReadModelSql: string;
  reviewTaskRowFromQueryRow(row: QueryResultRow): ReviewTaskRow;
  riskRegisterOperationalReadModelSql: string;
  riskRegisterTenantProfileFromRow(
    row: QueryResultRow | undefined,
    tenantExternalKey: string
  ): TenantProfile;
  riskRegisterTenantProfileSql: string;
  riskRegisterVerifiedOperationalRows(
    rows: QueryResultRow[],
    tenantExternalKey: string
  ): OperationalRow[] | Promise<OperationalRow[]>;
  serviceName: string;
  tenantExternalKeyToUuid(scope: "enterprise_tenant", tenantExternalKey: string): Promise<string>;
  usageOperationalRecordRowFromQueryRow(
    row: QueryResultRow,
    recordType: string
  ): UsageOperationalRecordRow;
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

export function createLaunchAnalyticsReadModel<
  Config,
  Authority,
  AnalyticsRow,
  Analytics,
  ImplementationReadinessRow,
  LaunchReadinessReport,
  TenantProfile,
  LaunchPolicy,
  OperationalRow extends { record_type?: string | null },
  LaunchWorkOrderRow,
  LaunchWorkOrder,
  AuditIntegrityReport,
  AuditLogEntry,
  AiSafetyEvaluationRow,
  AiSafetyEvaluation,
  RiskRegister,
  WorkerLaunchEvidencePacket,
  DistrictLaunchClassroom extends { id: string; organizationUnitId?: string },
  DistrictLaunchAssignment,
  DistrictLaunchUnit,
  PlanUsage,
  ReviewTaskRow,
  ReviewTask,
  WorkerDistrictLaunchConsole,
  UsageOperationalRecordRow,
  UsageReport,
  PolicyViolation,
  PolicyRemediationEvidence,
  CustomerSuccessPlan,
  WorkerRenewalEvidencePacket
>(
  dependencies: LaunchAnalyticsReadModelDependencies<
    Config,
    Authority,
    AnalyticsRow,
    Analytics,
    ImplementationReadinessRow,
    LaunchReadinessReport,
    TenantProfile,
    LaunchPolicy,
    OperationalRow,
    LaunchWorkOrderRow,
    LaunchWorkOrder,
    AuditIntegrityReport,
    AuditLogEntry,
    AiSafetyEvaluationRow,
    AiSafetyEvaluation,
    RiskRegister,
    WorkerLaunchEvidencePacket,
    DistrictLaunchClassroom,
    DistrictLaunchAssignment,
    DistrictLaunchUnit,
    PlanUsage,
    ReviewTaskRow,
    ReviewTask,
    WorkerDistrictLaunchConsole,
    UsageOperationalRecordRow,
    UsageReport,
    PolicyViolation,
    PolicyRemediationEvidence,
    CustomerSuccessPlan,
    WorkerRenewalEvidencePacket
  >
) {
  async function readAnalyticsFromPostgres(
    input: LaunchAnalyticsReadInput<Config>
  ): Promise<Analytics> {
    const sessionProof = dependencies.requiredSessionProof(input.request);
    const tenantUuid = await dependencies.tenantExternalKeyToUuid(
      "enterprise_tenant",
      input.tenantExternalKey
    );

    return withWorkerPostgresTransaction({
      serviceName: dependencies.serviceName,
      clientEndError: "analytics_read_model_client_end_failed",
      connectionString: input.connectionString,
      createPostgresClient: input.createPostgresClient,
      rollbackError: "analytics_read_model_rollback_failed",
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

        const result = await client.query(dependencies.analyticsReadModelSql, [tenantUuid]);
        const row = result.rows[0]
          ? dependencies.analyticsRowFromQueryRow(result.rows[0])
          : undefined;

        if (!row) {
          throw new Error("analytics_read_model_missing");
        }

        return dependencies.analyticsFromRow(row);
      }
    });
  }

  async function readImplementationReadinessFromPostgres(
    input: LaunchAnalyticsReadInput<Config>
  ): Promise<LaunchReadinessReport> {
    const sessionProof = dependencies.requiredSessionProof(input.request);
    const tenantUuid = await dependencies.tenantExternalKeyToUuid(
      "enterprise_tenant",
      input.tenantExternalKey
    );

    return withWorkerPostgresTransaction({
      serviceName: dependencies.serviceName,
      clientEndError: "implementation_readiness_read_model_client_end_failed",
      connectionString: input.connectionString,
      createPostgresClient: input.createPostgresClient,
      rollbackError: "implementation_readiness_read_model_rollback_failed",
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

        const result = await client.query(dependencies.implementationReadinessReadModelSql, [
          tenantUuid
        ]);
        const row = result.rows[0]
          ? dependencies.implementationReadinessRowFromQueryRow(result.rows[0])
          : undefined;
        return dependencies.implementationReadinessFromRow(row);
      }
    });
  }

  async function readLaunchEvidenceFromPostgres(
    input: GeneratedLaunchAnalyticsReadInput<Config>
  ): Promise<WorkerLaunchEvidencePacket> {
    const sessionProof = dependencies.requiredSessionProof(input.request);
    const tenantUuid = await dependencies.tenantExternalKeyToUuid(
      "enterprise_tenant",
      input.tenantExternalKey
    );

    return withWorkerPostgresTransaction({
      serviceName: dependencies.serviceName,
      clientEndError: "launch_evidence_read_model_client_end_failed",
      connectionString: input.connectionString,
      createPostgresClient: input.createPostgresClient,
      rollbackError: "launch_evidence_read_model_rollback_failed",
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

        const tenantProfileResult = await client.query(
          dependencies.launchEvidenceTenantProfileSql,
          [tenantUuid]
        );
        const launchPolicyResult = await client.query(
          dependencies.launchOperationsPolicyReadModelSql,
          [tenantUuid]
        );
        const readinessResult = await client.query(
          dependencies.implementationReadinessReadModelSql,
          [tenantUuid]
        );
        const operationalResult = await client.query(
          dependencies.riskRegisterOperationalReadModelSql,
          [tenantUuid, [...dependencies.launchEvidenceOperationalRecordTypes]]
        );
        const launchWorkOrderResult = await client.query(
          dependencies.launchWorkOrderQueueReadModelSql,
          [tenantUuid]
        );
        const auditResult = await client.query(dependencies.auditLogIntegrityReadModelSql, [
          tenantUuid
        ]);
        const aiSafetyResult = await client.query(dependencies.aiSafetyEvaluationsReadModelSql, [
          tenantUuid
        ]);
        const generatedAt = input.generatedAt.toISOString();
        const tenantProfile = dependencies.launchEvidenceTenantProfileFromRow(
          tenantProfileResult.rows[0],
          input.tenantExternalKey
        );
        const readiness = await dependencies.implementationReadinessFromRow(
          readinessResult.rows[0]
            ? dependencies.implementationReadinessRowFromQueryRow(readinessResult.rows[0])
            : undefined
        );
        const operationalRows = await dependencies.riskRegisterVerifiedOperationalRows(
          operationalResult.rows,
          input.tenantExternalKey
        );
        const launchWorkOrders = launchWorkOrderResult.rows.map((row) =>
          dependencies.launchWorkOrderFromRow(
            dependencies.launchWorkOrderRowFromQueryRow(row),
            input.tenantExternalKey
          )
        );
        const auditIntegrity = await dependencies.buildAuditIntegrityReportFromRows(
          auditResult.rows,
          input.tenantExternalKey
        );
        const auditLog = dependencies.auditLogEntriesFromRows(
          auditResult.rows,
          input.tenantExternalKey
        );
        const aiSafetyEvaluations = aiSafetyResult.rows.map((row) =>
          dependencies.aiSafetyEvaluationFromRow(
            dependencies.aiSafetyEvaluationRowFromQueryRow(row),
            input.tenantExternalKey
          )
        );
        const riskRegister = await dependencies.buildWorkerRiskRegister({
          aiSafetyEvaluations,
          generatedAt,
          operationalRows,
          policy: dependencies.launchOperationsPolicyFromRow(launchPolicyResult.rows[0]),
          tenantExternalKey: input.tenantExternalKey,
          tenantProfile
        });
        return dependencies.buildWorkerLaunchEvidencePacket({
          aiSafetyEvaluations,
          auditIntegrity,
          auditLog,
          generatedAt,
          launchWorkOrders,
          operationalRows,
          readiness,
          riskRegister,
          tenantExternalKey: input.tenantExternalKey,
          tenantProfile
        });
      }
    });
  }

  async function readDistrictLaunchConsoleFromPostgres(
    input: GeneratedLaunchAnalyticsReadInput<Config>
  ): Promise<WorkerDistrictLaunchConsole> {
    const sessionProof = dependencies.requiredSessionProof(input.request);
    const tenantUuid = await dependencies.tenantExternalKeyToUuid(
      "enterprise_tenant",
      input.tenantExternalKey
    );

    return withWorkerPostgresTransaction({
      serviceName: dependencies.serviceName,
      clientEndError: "district_launch_console_read_model_client_end_failed",
      connectionString: input.connectionString,
      createPostgresClient: input.createPostgresClient,
      rollbackError: "district_launch_console_read_model_rollback_failed",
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

        const tenantProfileResult = await client.query(
          dependencies.launchEvidenceTenantProfileSql,
          [tenantUuid]
        );
        const readinessResult = await client.query(
          dependencies.implementationReadinessReadModelSql,
          [tenantUuid]
        );
        const planUsageResult = await client.query(dependencies.usageReportPlanUsageSql, [
          tenantUuid
        ]);
        const organizationUnitResult = await client.query(
          dependencies.districtLaunchOrganizationUnitsSql,
          [tenantUuid]
        );
        const classroomResult = await client.query(dependencies.districtLaunchClassroomsSql, [
          tenantUuid
        ]);
        const assignmentResult = await client.query(
          dependencies.progressAnalyticsAssignmentsReadModelSql,
          [tenantUuid]
        );
        const reviewTaskResult = await client.query(dependencies.reviewTaskQueueReadModelSql, [
          tenantUuid
        ]);
        const aiSafetyResult = await client.query(dependencies.aiSafetyEvaluationsReadModelSql, [
          tenantUuid
        ]);
        const classrooms = classroomResult.rows.map(dependencies.districtLaunchClassroomFromRow);
        const classroomOrganizationUnitById = new Map(
          classrooms.map((classroom) => [classroom.id, classroom.organizationUnitId])
        );
        return dependencies.buildWorkerDistrictLaunchConsole({
          aiSafetyEvaluations: aiSafetyResult.rows.map((row) =>
            dependencies.aiSafetyEvaluationFromRow(
              dependencies.aiSafetyEvaluationRowFromQueryRow(row),
              input.tenantExternalKey
            )
          ),
          assignments: assignmentResult.rows.map((row) =>
            dependencies.districtLaunchAssignmentFromRow(row, classroomOrganizationUnitById)
          ),
          classrooms,
          generatedAt: input.generatedAt.toISOString(),
          planUsage: await dependencies.planUsageFromRow(
            dependencies.usageOperationalRecordRowFromQueryRow(
              planUsageResult.rows[0] ?? {},
              "plan_usage_snapshot"
            ),
            input.tenantExternalKey
          ),
          readiness: await dependencies.implementationReadinessFromRow(
            readinessResult.rows[0]
              ? dependencies.implementationReadinessRowFromQueryRow(readinessResult.rows[0])
              : undefined
          ),
          reviewTasks: reviewTaskResult.rows.map((row) =>
            dependencies.reviewTaskFromRow(
              dependencies.reviewTaskRowFromQueryRow(row),
              input.tenantExternalKey
            )
          ),
          tenantExternalKey: input.tenantExternalKey,
          tenantProfile: dependencies.launchEvidenceTenantProfileFromRow(
            tenantProfileResult.rows[0],
            input.tenantExternalKey
          ),
          units: organizationUnitResult.rows.map(dependencies.districtLaunchUnitFromRow)
        });
      }
    });
  }

  async function readRenewalEvidenceFromPostgres(
    input: RenewalEvidenceReadInput<Config>
  ): Promise<WorkerRenewalEvidencePacket> {
    const sessionProof = dependencies.requiredSessionProof(input.request);
    const tenantUuid = await dependencies.tenantExternalKeyToUuid(
      "enterprise_tenant",
      input.tenantExternalKey
    );

    return withWorkerPostgresTransaction({
      serviceName: dependencies.serviceName,
      clientEndError: "renewal_evidence_read_model_client_end_failed",
      connectionString: input.connectionString,
      createPostgresClient: input.createPostgresClient,
      rollbackError: "renewal_evidence_read_model_rollback_failed",
      run: async (client) => {
        await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenantUuid]);
        await dependencies.authorizeWorkerSessionForRoute({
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

        const periodValues = [tenantUuid, input.periodStart, input.periodEnd] as const;
        const tenantProfileResult = await client.query(dependencies.riskRegisterTenantProfileSql, [
          tenantUuid
        ]);
        const launchPolicyResult = await client.query(
          dependencies.launchOperationsPolicyReadModelSql,
          [tenantUuid]
        );
        const readinessResult = await client.query(
          dependencies.implementationReadinessReadModelSql,
          [tenantUuid]
        );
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
        const operationalResult = await client.query(
          dependencies.riskRegisterOperationalReadModelSql,
          [tenantUuid, [...dependencies.renewalEvidenceOperationalRecordTypes]]
        );
        const launchWorkOrderResult = await client.query(
          dependencies.launchWorkOrderQueueReadModelSql,
          [tenantUuid]
        );
        const customerSuccessPlanResult = await client.query(
          dependencies.renewalEvidenceCustomerSuccessPlanSql,
          [tenantUuid]
        );
        const auditIntegrityResult = await client.query(
          dependencies.auditLogIntegrityReadModelSql,
          [tenantUuid]
        );
        const aiSafetyResult = await client.query(dependencies.aiSafetyEvaluationsReadModelSql, [
          tenantUuid
        ]);
        const operationalRows = await dependencies.riskRegisterVerifiedOperationalRows(
          operationalResult.rows,
          input.tenantExternalKey
        );
        const readiness = await dependencies.implementationReadinessFromRow(
          readinessResult.rows[0]
            ? dependencies.implementationReadinessRowFromQueryRow(readinessResult.rows[0])
            : undefined
        );
        const usageReport = await dependencies.usageReportFromRows({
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
        const launchWorkOrders = launchWorkOrderResult.rows.map((row) =>
          dependencies.launchWorkOrderFromRow(
            row as LaunchWorkOrderRow,
            input.tenantExternalKey
          )
        );
        const policyViolations = await Promise.all(
          operationalRows
            .filter((row) => row.record_type === "policy_violation")
            .map((row) => dependencies.policyViolationFromRow(row, input.tenantExternalKey))
        );
        const auditLog = dependencies.auditLogEntriesFromRows(
          auditIntegrityResult.rows,
          input.tenantExternalKey
        );
        const auditIntegrity = await dependencies.buildAuditIntegrityReportFromRows(
          auditIntegrityResult.rows,
          input.tenantExternalKey
        );
        const riskRegister = await dependencies.buildWorkerRiskRegister({
          aiSafetyEvaluations: aiSafetyResult.rows.map((row) =>
            dependencies.aiSafetyEvaluationFromRow(
              dependencies.aiSafetyEvaluationRowFromQueryRow(row),
              input.tenantExternalKey
            )
          ),
          generatedAt: input.generatedAt.toISOString(),
          operationalRows,
          policy: dependencies.launchOperationsPolicyFromRow(launchPolicyResult.rows[0]),
          tenantExternalKey: input.tenantExternalKey,
          tenantProfile: dependencies.riskRegisterTenantProfileFromRow(
            tenantProfileResult.rows[0],
            input.tenantExternalKey
          )
        });
        const customerSuccessPlan = await dependencies.customerSuccessPlanFromRow(
          dependencies.usageOperationalRecordRowFromQueryRow(
            customerSuccessPlanResult.rows[0] ?? {},
            "customer_success_plan"
          ),
          input.tenantExternalKey
        );
        return dependencies.buildWorkerRenewalEvidencePacket({
          auditIntegrity,
          auditLog,
          customerSuccessPlan,
          generatedAt: input.generatedAt.toISOString(),
          launchReadiness: readiness,
          policyRemediationEvidence: dependencies.buildWorkerPolicyRemediationEvidence(
            policyViolations,
            launchWorkOrders
          ),
          riskRegister,
          tenantExternalKey: input.tenantExternalKey,
          tenantProfile: dependencies.riskRegisterTenantProfileFromRow(
            tenantProfileResult.rows[0],
            input.tenantExternalKey
          ),
          usageReport
        });
      }
    });
  }

  return {
    readAnalyticsFromPostgres,
    readDistrictLaunchConsoleFromPostgres,
    readImplementationReadinessFromPostgres,
    readLaunchEvidenceFromPostgres,
    readRenewalEvidenceFromPostgres
  };
}
