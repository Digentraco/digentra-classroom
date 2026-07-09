import type { QueryResultRow } from "pg";
import type { PostgresClientLike } from "./postgresTransaction";
import { withWorkerPostgresTransaction } from "./postgresTransaction";

/**
 * Slice S35 extracts AI governance read orchestration. Shared projection helpers
 * stay injected so extraction does not change production authorization semantics.
 */

export type AiGovernanceReadInput<Config> = {
  audience: string;
  config: Config;
  connectionString: string;
  createPostgresClient(connectionString: string): PostgresClientLike;
  now: Date;
  request: Request;
  tenantExternalKey: string;
};

export type AiGovernancePolicyDecisionReadInput<Config> =
  AiGovernanceReadInput<Config> & {
    limit: number;
  };

export type AiGovernanceOperationsEvidenceFilter<
  Category extends string = string,
  ExportProfile = unknown,
  Status extends string = string
> = {
  category?: Category;
  exportProfile?: ExportProfile;
  limit?: number;
  releaseGate?: string;
  status?: Status;
};

export type AiGovernanceOperationsEvidenceReadInput<
  Config,
  EvidenceFilter
> = AiGovernanceReadInput<Config> & {
  filters: EvidenceFilter;
};

export type AiGovernanceProviderObservabilityReadInput<Config> =
  AiGovernanceReadInput<Config> & {
    windowHours: number;
  };

type AiGovernanceReadPermission = "approval.review" | "security.manage";

type AiGovernanceOperationsEvidenceResult<Evidence, EvidenceFilter, ExportBundle> = {
  evidence: Evidence[];
  exportBundle?: ExportBundle;
};

type AiProviderObservabilityReportInput<AiJob, ModelConfig> = {
  jobs: AiJob[];
  modelConfigs: ModelConfig[];
  periodEnd: string;
  periodStart: string;
  windowHours: number;
};

export type AiGovernanceReadModelDependencies<
  Config,
  Authority = unknown,
  AiSafetyEvaluationRow = unknown,
  AiSafetyEvaluation = unknown,
  AiSafetyEvaluationSummary = unknown,
  AiEvaluationRegressionReport = unknown,
  PolicyDecision = unknown,
  ProviderCredentialRow extends QueryResultRow = QueryResultRow,
  ProviderCredential = unknown,
  EvidenceCategory extends string = string,
  EvidenceRecordType extends string = string,
  EvidenceRow = unknown,
  Evidence = unknown,
  EvidenceStatus extends string = string,
  EvidenceExportProfile = unknown,
  EvidenceFilter extends AiGovernanceOperationsEvidenceFilter<
    EvidenceCategory,
    EvidenceExportProfile,
    EvidenceStatus
  > = AiGovernanceOperationsEvidenceFilter<
    EvidenceCategory,
    EvidenceExportProfile,
    EvidenceStatus
  >,
  EvidenceExportBundle = unknown,
  AiJobRow extends QueryResultRow = QueryResultRow,
  AiJob = unknown,
  ModelConfigRow extends QueryResultRow = QueryResultRow,
  ModelConfig = unknown,
  ProviderObservabilityReport = unknown
> = {
  aiJobFromRow(row: AiJobRow, tenantExternalKey: string): AiJob;
  aiModelConfigFromRow(row: ModelConfigRow, tenantExternalKey: string): ModelConfig;
  aiModelConfigsReadModelSql: string;
  aiOperationsEvidenceFromRow(
    row: EvidenceRow,
    tenantExternalKey: string
  ): Evidence | Promise<Evidence>;
  aiOperationsEvidenceRecordTypeByCategory: Record<EvidenceCategory, EvidenceRecordType>;
  aiOperationsEvidenceRecordTypes: readonly EvidenceRecordType[];
  aiOperationsEvidenceRowFromQueryRow(row: QueryResultRow): EvidenceRow;
  aiProviderCredentialFromRow(
    row: ProviderCredentialRow,
    tenantExternalKey: string
  ): ProviderCredential | Promise<ProviderCredential>;
  aiSafetyEvaluationFromRow(
    row: AiSafetyEvaluationRow,
    tenantExternalKey: string
  ): AiSafetyEvaluation;
  aiSafetyEvaluationRowFromQueryRow(row: QueryResultRow): AiSafetyEvaluationRow;
  authorizeWorkerSessionForRoute(input: {
    audience: string;
    client: PostgresClientLike;
    config: Config;
    now: Date;
    permission: AiGovernanceReadPermission;
    request: Request;
    sessionProof: string;
    tenantExternalKey: string;
    tenantUuid: string;
  }): Promise<Authority>;
  buildAiEvaluationRegressionReport(
    evaluations: AiSafetyEvaluation[],
    tenantExternalKey: string
  ): AiEvaluationRegressionReport;
  buildAiOperationsEvidenceExport(input: {
    evidence: Evidence[];
    filters: EvidenceFilter;
    profile: EvidenceExportProfile;
  }): EvidenceExportBundle;
  buildAiProviderObservabilityReport(
    input: AiProviderObservabilityReportInput<AiJob, ModelConfig>
  ): ProviderObservabilityReport;
  buildAiSafetyEvaluationSummary(
    evaluations: AiSafetyEvaluation[],
    tenantExternalKey: string
  ): AiSafetyEvaluationSummary;
  policyDecisionFromQueryRow(row: QueryResultRow, tenantExternalKey: string): PolicyDecision;
  requiredSessionProof(request: Request): string;
  serviceName: string;
  tenantExternalKeyToUuid(scope: "enterprise_tenant", tenantExternalKey: string): Promise<string>;
};

export const aiSafetyEvaluationsReadModelSql = `
SELECT jobs.id::text AS id, jobs.external_key,
  jobs.requested_by_user_id::text AS requested_by_user_id,
  requesters.external_key AS requester_external_key,
  requesters.name AS requester_name,
  jobs.provider_key,
  jobs.prompt_hash,
  jobs.input,
  jobs.output,
  jobs.created_at,
  jobs.completed_at
FROM enterprise_ai_generation_jobs jobs
LEFT JOIN enterprise_users requesters
  ON requesters.id = jobs.requested_by_user_id
  AND requesters.tenant_id = jobs.tenant_id
  AND requesters.deleted_at IS NULL
WHERE jobs.tenant_id = $1
  AND jobs.metadata ? 'aiSafetyEvaluationId'
ORDER BY jobs.completed_at DESC NULLS LAST, jobs.created_at DESC, jobs.external_key ASC
`;

export const aiPolicyDecisionsReadModelSql = `
SELECT decisions.id::text AS id, decisions.external_key,
  decisions.actor_user_id::text AS actor_user_id,
  actors.external_key AS actor_external_key,
  actors.name AS actor_name,
  decisions.action,
  decisions.effect,
  decisions.reasons,
  decisions.context,
  decisions.created_at
FROM enterprise_policy_decisions decisions
LEFT JOIN enterprise_users actors
  ON actors.id = decisions.actor_user_id
  AND actors.tenant_id = decisions.tenant_id
  AND actors.deleted_at IS NULL
WHERE decisions.tenant_id = $1
  AND decisions.action = 'resource.generate'
ORDER BY decisions.created_at DESC, decisions.external_key ASC
LIMIT $2
`;

export const aiProviderCredentialsReadModelSql = `
SELECT credentials.id::text AS id,
  tenants.external_key AS tenant_external_key,
  credentials.provider_key,
  credentials.external_key,
  credentials.display_name,
  credentials.status,
  credentials.credential_type,
  credentials.secret_ref,
  credentials.allowed_modalities,
  credentials.metadata,
  credentials.rotated_from_credential_id::text AS rotated_from_credential_id,
  credentials.rotation_reason,
  credentials.rotation_due_at,
  credentials.rotated_at,
  credentials.last_used_at,
  credentials.disabled_at,
  credentials.created_at,
  credentials.updated_at
FROM enterprise_ai_provider_credentials credentials
JOIN enterprise_tenants tenants
  ON tenants.id = credentials.tenant_id
  AND tenants.deleted_at IS NULL
WHERE credentials.tenant_id = $1
ORDER BY credentials.updated_at DESC, credentials.id ASC
`;

export const aiProviderObservabilityJobsSql = `
SELECT jobs.id, tenants.external_key AS tenant_external_key,
  requesters.external_key AS requested_by_external_key,
  jobs.provider_key, jobs.model_id, jobs.status,
  jobs.external_request_id, jobs.external_gateway_request_id,
  jobs.prompt_hash, jobs.input, jobs.output, jobs.error_message,
  jobs.cost_cents, jobs.latency_ms, jobs.metadata,
  jobs.created_at, jobs.updated_at, jobs.completed_at
FROM enterprise_ai_generation_jobs jobs
JOIN enterprise_tenants tenants ON tenants.id = jobs.tenant_id
LEFT JOIN enterprise_users requesters ON requesters.id = jobs.requested_by_user_id
WHERE jobs.tenant_id = $1
  AND jobs.created_at >= now() - ($2::int * interval '1 hour')
ORDER BY jobs.created_at DESC
LIMIT 2000
`;

export const aiOperationsEvidenceReadModelSql = `
SELECT external_key, record_type, payload, payload_sha256, payload_integrity_version
FROM enterprise_operational_records
WHERE tenant_id = $1
  AND deleted_at IS NULL
  AND record_type = ANY($2::text[])
  AND ($3::text IS NULL OR status = $3)
  AND ($4::text IS NULL OR payload->>'releaseGate' = $4)
ORDER BY occurred_at DESC NULLS LAST, updated_at DESC, order_index
LIMIT $5
`;

function aiOperationsEvidenceLimit(limit: number | undefined): number {
  return Number.isFinite(limit)
    ? Math.min(Math.max(Math.trunc(limit as number), 1), 100)
    : 50;
}

export function createAiGovernanceReadModel<
  Config,
  Authority,
  AiSafetyEvaluationRow,
  AiSafetyEvaluation,
  AiSafetyEvaluationSummary,
  AiEvaluationRegressionReport,
  PolicyDecision,
  ProviderCredentialRow extends QueryResultRow,
  ProviderCredential,
  EvidenceCategory extends string,
  EvidenceRecordType extends string,
  EvidenceRow,
  Evidence,
  EvidenceStatus extends string,
  EvidenceExportProfile,
  EvidenceFilter extends AiGovernanceOperationsEvidenceFilter<
    EvidenceCategory,
    EvidenceExportProfile,
    EvidenceStatus
  >,
  EvidenceExportBundle,
  AiJobRow extends QueryResultRow,
  AiJob,
  ModelConfigRow extends QueryResultRow,
  ModelConfig,
  ProviderObservabilityReport
>(
  dependencies: AiGovernanceReadModelDependencies<
    Config,
    Authority,
    AiSafetyEvaluationRow,
    AiSafetyEvaluation,
    AiSafetyEvaluationSummary,
    AiEvaluationRegressionReport,
    PolicyDecision,
    ProviderCredentialRow,
    ProviderCredential,
    EvidenceCategory,
    EvidenceRecordType,
    EvidenceRow,
    Evidence,
    EvidenceStatus,
    EvidenceExportProfile,
    EvidenceFilter,
    EvidenceExportBundle,
    AiJobRow,
    AiJob,
    ModelConfigRow,
    ModelConfig,
    ProviderObservabilityReport
  >
) {
  async function readAiSafetyEvaluationSummaryFromPostgres(
    input: AiGovernanceReadInput<Config>
  ): Promise<AiSafetyEvaluationSummary> {
    const sessionProof = dependencies.requiredSessionProof(input.request);
    const tenantUuid = await dependencies.tenantExternalKeyToUuid(
      "enterprise_tenant",
      input.tenantExternalKey
    );

    return withWorkerPostgresTransaction({
      serviceName: dependencies.serviceName,
      clientEndError: "ai_safety_evaluations_read_model_client_end_failed",
      connectionString: input.connectionString,
      createPostgresClient: input.createPostgresClient,
      rollbackError: "ai_safety_evaluations_read_model_rollback_failed",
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

        const result = await client.query(aiSafetyEvaluationsReadModelSql, [tenantUuid]);
        const evaluations = result.rows.map((row) =>
          dependencies.aiSafetyEvaluationFromRow(
            dependencies.aiSafetyEvaluationRowFromQueryRow(row),
            input.tenantExternalKey
          )
        );

        return dependencies.buildAiSafetyEvaluationSummary(
          evaluations,
          input.tenantExternalKey
        );
      }
    });
  }

  async function readAiEvaluationRegressionReportFromPostgres(
    input: AiGovernanceReadInput<Config>
  ): Promise<AiEvaluationRegressionReport> {
    const sessionProof = dependencies.requiredSessionProof(input.request);
    const tenantUuid = await dependencies.tenantExternalKeyToUuid(
      "enterprise_tenant",
      input.tenantExternalKey
    );

    return withWorkerPostgresTransaction({
      serviceName: dependencies.serviceName,
      clientEndError: "ai_evaluation_regressions_read_model_client_end_failed",
      connectionString: input.connectionString,
      createPostgresClient: input.createPostgresClient,
      rollbackError: "ai_evaluation_regressions_read_model_rollback_failed",
      run: async (client) => {
        await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenantUuid]);
        await dependencies.authorizeWorkerSessionForRoute({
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

        const result = await client.query(aiSafetyEvaluationsReadModelSql, [tenantUuid]);
        const evaluations = result.rows.map((row) =>
          dependencies.aiSafetyEvaluationFromRow(
            dependencies.aiSafetyEvaluationRowFromQueryRow(row),
            input.tenantExternalKey
          )
        );

        return dependencies.buildAiEvaluationRegressionReport(
          evaluations,
          input.tenantExternalKey
        );
      }
    });
  }

  async function readAiPolicyDecisionsFromPostgres(
    input: AiGovernancePolicyDecisionReadInput<Config>
  ): Promise<PolicyDecision[]> {
    const sessionProof = dependencies.requiredSessionProof(input.request);
    const tenantUuid = await dependencies.tenantExternalKeyToUuid(
      "enterprise_tenant",
      input.tenantExternalKey
    );

    return withWorkerPostgresTransaction({
      serviceName: dependencies.serviceName,
      clientEndError: "ai_policy_decisions_read_model_client_end_failed",
      connectionString: input.connectionString,
      createPostgresClient: input.createPostgresClient,
      rollbackError: "ai_policy_decisions_read_model_rollback_failed",
      run: async (client) => {
        await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenantUuid]);
        await dependencies.authorizeWorkerSessionForRoute({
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

        const result = await client.query(aiPolicyDecisionsReadModelSql, [
          tenantUuid,
          input.limit
        ]);

        return result.rows.map((row) =>
          dependencies.policyDecisionFromQueryRow(row, input.tenantExternalKey)
        );
      }
    });
  }

  async function readAiProviderCredentialsFromPostgres(
    input: AiGovernanceReadInput<Config>
  ): Promise<ProviderCredential[]> {
    const sessionProof = dependencies.requiredSessionProof(input.request);
    const tenantUuid = await dependencies.tenantExternalKeyToUuid(
      "enterprise_tenant",
      input.tenantExternalKey
    );

    return withWorkerPostgresTransaction({
      serviceName: dependencies.serviceName,
      clientEndError: "ai_provider_credentials_read_model_client_end_failed",
      connectionString: input.connectionString,
      createPostgresClient: input.createPostgresClient,
      rollbackError: "ai_provider_credentials_read_model_rollback_failed",
      run: async (client) => {
        await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenantUuid]);
        await dependencies.authorizeWorkerSessionForRoute({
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

        const result = await client.query(aiProviderCredentialsReadModelSql, [tenantUuid]);
        const providerCredentials: ProviderCredential[] = [];

        for (const row of result.rows) {
          providerCredentials.push(
            await dependencies.aiProviderCredentialFromRow(
              row as ProviderCredentialRow,
              input.tenantExternalKey
            )
          );
        }

        return providerCredentials;
      }
    });
  }

  async function readAiOperationsEvidenceFromPostgres(
    input: AiGovernanceOperationsEvidenceReadInput<Config, EvidenceFilter>
  ): Promise<AiGovernanceOperationsEvidenceResult<Evidence, EvidenceFilter, EvidenceExportBundle>> {
    const sessionProof = dependencies.requiredSessionProof(input.request);
    const tenantUuid = await dependencies.tenantExternalKeyToUuid(
      "enterprise_tenant",
      input.tenantExternalKey
    );

    return withWorkerPostgresTransaction({
      serviceName: dependencies.serviceName,
      clientEndError: "ai_operations_evidence_read_model_client_end_failed",
      connectionString: input.connectionString,
      createPostgresClient: input.createPostgresClient,
      rollbackError: "ai_operations_evidence_read_model_rollback_failed",
      run: async (client) => {
        await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenantUuid]);
        await dependencies.authorizeWorkerSessionForRoute({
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

        const recordTypes = input.filters.category
          ? [dependencies.aiOperationsEvidenceRecordTypeByCategory[input.filters.category]]
          : [...dependencies.aiOperationsEvidenceRecordTypes];
        const result = await client.query(aiOperationsEvidenceReadModelSql, [
          tenantUuid,
          recordTypes,
          input.filters.status ?? null,
          input.filters.releaseGate ?? null,
          aiOperationsEvidenceLimit(input.filters.limit)
        ]);
        const evidence: Evidence[] = [];

        for (const row of result.rows) {
          evidence.push(
            await dependencies.aiOperationsEvidenceFromRow(
              dependencies.aiOperationsEvidenceRowFromQueryRow(row),
              input.tenantExternalKey
            )
          );
        }

        const response: AiGovernanceOperationsEvidenceResult<
          Evidence,
          EvidenceFilter,
          EvidenceExportBundle
        > = {
          evidence
        };

        if (input.filters.exportProfile !== undefined) {
          response.exportBundle = dependencies.buildAiOperationsEvidenceExport({
            evidence,
            filters: input.filters,
            profile: input.filters.exportProfile
          });
        }

        return response;
      }
    });
  }

  async function readAiProviderObservabilityFromPostgres(
    input: AiGovernanceProviderObservabilityReadInput<Config>
  ): Promise<ProviderObservabilityReport> {
    const sessionProof = dependencies.requiredSessionProof(input.request);
    const tenantUuid = await dependencies.tenantExternalKeyToUuid(
      "enterprise_tenant",
      input.tenantExternalKey
    );

    return withWorkerPostgresTransaction({
      serviceName: dependencies.serviceName,
      clientEndError: "ai_provider_observability_read_model_client_end_failed",
      connectionString: input.connectionString,
      createPostgresClient: input.createPostgresClient,
      rollbackError: "ai_provider_observability_read_model_rollback_failed",
      run: async (client) => {
        await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenantUuid]);
        await dependencies.authorizeWorkerSessionForRoute({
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

        const jobsResult = await client.query(aiProviderObservabilityJobsSql, [
          tenantUuid,
          input.windowHours
        ]);
        const configsResult = await client.query(dependencies.aiModelConfigsReadModelSql, [
          tenantUuid,
          null,
          null
        ]);
        const periodEnd = input.now.toISOString();
        const periodStart = new Date(
          input.now.getTime() - input.windowHours * 60 * 60 * 1000
        ).toISOString();

        return dependencies.buildAiProviderObservabilityReport({
          jobs: jobsResult.rows.map((row) =>
            dependencies.aiJobFromRow(row as AiJobRow, input.tenantExternalKey)
          ),
          modelConfigs: configsResult.rows.map((row) =>
            dependencies.aiModelConfigFromRow(row as ModelConfigRow, input.tenantExternalKey)
          ),
          periodEnd,
          periodStart,
          windowHours: input.windowHours
        });
      }
    });
  }

  return {
    readAiEvaluationRegressionReportFromPostgres,
    readAiOperationsEvidenceFromPostgres,
    readAiPolicyDecisionsFromPostgres,
    readAiProviderCredentialsFromPostgres,
    readAiProviderObservabilityFromPostgres,
    readAiSafetyEvaluationSummaryFromPostgres
  };
}
