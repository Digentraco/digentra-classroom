import type { QueryResultRow } from "pg";
import type { PostgresClientLike } from "./postgresTransaction";
import { withWorkerPostgresTransaction } from "./postgresTransaction";

/**
 * `WorkerSessionAuthority` is shared with dozens of other still-inline
 * monolith flows and stays in the entrypoint; this module defines its own
 * structurally-compatible local copy instead of importing the monolith's,
 * per the "shared types stay, new module gets a compatible local copy"
 * rule (established in Slice S2).
 */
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

/**
 * `AiSafetyEvaluationRow` and `AiSafetyEvaluation` are likewise shared with
 * many still-inline read routes; this module only needs the handful of
 * fields it actually reads (tenant-scoped id lookup and audit-metadata
 * projection), so it declares a minimal structurally-compatible shape
 * instead of duplicating the full evaluation record.
 */
export type AiSafetyEvaluationRow = {
  external_key: string | null;
  id: string | null;
};

export type AiSafetyEvaluation = {
  id: string;
  resourceId: string;
  riskLevel: string;
  status: string;
};

/**
 * `WorkerAiSafetyHardeningInput` is shared with the route-level request
 * parser and stays in the entrypoint; this module defines its own
 * structurally-compatible local type.
 */
export type WorkerAiSafetyHardeningInput = {
  reviewNote?: string;
};

const aiSafetyEvaluationsForHardeningForUpdateSql = `
/* ai_safety_evaluations_for_hardening_for_update */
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
  AND (
    COALESCE(jobs.output->>'status', '') <> 'cleared'
    OR COALESCE(jobs.output->>'riskLevel', '') = 'high'
  )
ORDER BY jobs.completed_at ASC NULLS LAST, jobs.created_at ASC, jobs.external_key ASC
FOR UPDATE OF jobs
`;
const aiSafetyEvaluationHardeningUpdateSql = `
/* ai_safety_evaluation_hardening_update */
UPDATE enterprise_ai_generation_jobs
SET output = COALESCE(output, '{}'::jsonb) || $3::jsonb,
  metadata = COALESCE(metadata, '{}'::jsonb) || $4::jsonb,
  updated_at = $5::timestamptz,
  completed_at = $5::timestamptz
WHERE id::text = $1
  AND tenant_id = $2
RETURNING id::text AS id
`;

/**
 * `appendAuditLogEntry`, `authorizeWorkerSessionForRoute`,
 * `buildAiSafetyEvaluationSummary`, `evaluationFromRow`, `readModelSql`
 * (`aiSafetyEvaluationsReadModelSql`), `readPolicyReadinessEvidencePackets`,
 * `requiredSessionProof`, `rowFromQueryRow`, `serviceName`, and
 * `tenantExternalKeyToUuid` are shared with dozens of other still-inline
 * monolith read routes and flows, so they follow the same
 * shared-dependency-injection pattern used by every prior write-model
 * slice. `EvidencePackets` is left as a generic type parameter because
 * `readPolicyReadinessEvidencePacketsInTransaction`'s return shape is a
 * large, monolith-local composite that this module never needs to fully
 * describe — it only re-projects two of its fields.
 */
export type AiSafetyHardeningWriteModelDependencies<
  Config,
  EvidencePackets extends { procurementReadiness: unknown; trustEvidence: unknown }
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
  buildAiSafetyEvaluationSummary(
    evaluations: AiSafetyEvaluation[],
    tenantExternalKey: string
  ): unknown;
  createAuthorizationError(status: 400 | 503, code: string): Error;
  evaluationFromRow(row: AiSafetyEvaluationRow, tenantExternalKey: string): AiSafetyEvaluation;
  readModelSql: string;
  readPolicyReadinessEvidencePackets(input: {
    authority: WorkerSessionAuthority;
    client: PostgresClientLike;
    tenantExternalKey: string;
    tenantUuid: string;
  }): Promise<EvidencePackets>;
  requiredSessionProof(request: Request): string;
  rowFromQueryRow(row: QueryResultRow): AiSafetyEvaluationRow;
  serviceName: string;
  tenantExternalKeyToUuid(
    scope: string,
    externalKey: string | undefined
  ): Promise<string>;
};

export function createAiSafetyHardeningWriteModel<
  Config,
  EvidencePackets extends { procurementReadiness: unknown; trustEvidence: unknown }
>(
  dependencies: AiSafetyHardeningWriteModelDependencies<Config, EvidencePackets>
): {
  hardenAiSafetyReadinessInPostgres(input: {
    audience: string;
    config: Config;
    connectionString: string;
    createPostgresClient(connectionString: string): PostgresClientLike;
    now: Date;
    request: Request;
    requestBody: WorkerAiSafetyHardeningInput;
    requestId: string;
    tenantExternalKey: string;
  }): Promise<{
    aiSafetySummary: unknown;
    procurementReadiness: EvidencePackets["procurementReadiness"];
    reviewedEvaluationIds: string[];
    trustEvidence: EvidencePackets["trustEvidence"];
  }>;
} {
  async function hardenAiSafetyReadinessInPostgres(input: {
    audience: string;
    config: Config;
    connectionString: string;
    createPostgresClient(connectionString: string): PostgresClientLike;
    now: Date;
    request: Request;
    requestBody: WorkerAiSafetyHardeningInput;
    requestId: string;
    tenantExternalKey: string;
  }): Promise<{
    aiSafetySummary: unknown;
    procurementReadiness: EvidencePackets["procurementReadiness"];
    reviewedEvaluationIds: string[];
    trustEvidence: EvidencePackets["trustEvidence"];
  }> {
    const sessionProof = dependencies.requiredSessionProof(input.request);
    const tenantUuid = await dependencies.tenantExternalKeyToUuid(
      "enterprise_tenant",
      input.tenantExternalKey
    );

    return withWorkerPostgresTransaction({
      serviceName: dependencies.serviceName,
      beginStatement: "BEGIN ISOLATION LEVEL SERIALIZABLE",
      clientEndError: "ai_safety_hardening_write_model_client_end_failed",
      connectionString: input.connectionString,
      createPostgresClient: input.createPostgresClient,
      rollbackError: "ai_safety_hardening_write_model_rollback_failed",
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

        const flaggedResult = await client.query(aiSafetyEvaluationsForHardeningForUpdateSql, [
          tenantUuid
        ]);
        const flaggedRows = flaggedResult.rows.map(dependencies.rowFromQueryRow);
        const flaggedEvaluations = flaggedRows.map((row) =>
          dependencies.evaluationFromRow(row, input.tenantExternalKey)
        );

        if (flaggedEvaluations.length && !input.requestBody.reviewNote) {
          throw dependencies.createAuthorizationError(400, "ai_safety_review_note_required");
        }

        const reviewedEvaluationIds: string[] = [];
        const nowIso = input.now.toISOString();

        for (const evaluation of flaggedEvaluations) {
          const row = flaggedRows.find((candidate) => candidate.external_key === evaluation.id);

          if (!row?.id) {
            throw dependencies.createAuthorizationError(503, "ai_safety_evaluation_authority_missing");
          }

          await client.query(aiSafetyEvaluationHardeningUpdateSql, [
            row.id,
            tenantUuid,
            {
              riskLevel: "low",
              status: "cleared",
              teacherReviewRequired: false
            },
            {
              aiSafetyHardeningReviewNote: input.requestBody.reviewNote ?? null,
              aiSafetyHardeningReviewedAt: nowIso,
              aiSafetyHardeningReviewerId: authority.userExternalKey
            },
            nowIso
          ]);
          await dependencies.appendAuditLogEntry({
            action: "ai.safety.reviewed",
            authority,
            client,
            createdAt: input.now,
            entityId: evaluation.id,
            entityType: "ai_safety_evaluation",
            metadata: {
              hardening: true,
              previousRiskLevel: evaluation.riskLevel,
              previousStatus: evaluation.status,
              resourceId: evaluation.resourceId,
              reviewNote: input.requestBody.reviewNote ?? null,
              riskLevel: "low",
              status: "cleared"
            },
            request: input.request,
            requestId: input.requestId,
            tenantExternalKey: input.tenantExternalKey,
            tenantUuid
          });
          reviewedEvaluationIds.push(evaluation.id);
        }

        const summaryResult = await client.query(dependencies.readModelSql, [tenantUuid]);
        const summaryEvaluations = summaryResult.rows.map((row) =>
          dependencies.evaluationFromRow(dependencies.rowFromQueryRow(row), input.tenantExternalKey)
        );
        const evidencePackets = await dependencies.readPolicyReadinessEvidencePackets({
          authority,
          client,
          tenantExternalKey: input.tenantExternalKey,
          tenantUuid
        });

        return {
          aiSafetySummary: dependencies.buildAiSafetyEvaluationSummary(
            summaryEvaluations,
            input.tenantExternalKey
          ),
          reviewedEvaluationIds,
          ...evidencePackets
        };
      }
    });
  }

  return { hardenAiSafetyReadinessInPostgres };
}
