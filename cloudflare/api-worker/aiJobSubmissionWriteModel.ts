import type { PostgresClientLike } from "./postgresTransaction";
import { withWorkerPostgresTransaction } from "./postgresTransaction";
import { assertNoOutboxSecretFields } from "./aiOutboxEventPrimitives";
import { nonEmptyString } from "./requestPrimitives";
import type { WorkerAiProviderKey } from "./aiModelConfigPrimitives";
import {
  aiJobFromRow,
  aiJobPayloadError,
  workerDefaultProviderForModality,
  type WorkerAiJob,
  type WorkerAiJobRow,
  type WorkerSubmitAiJobInput
} from "./aiJobPrimitives";

export type AiJobSubmissionIdempotencyClaim =
  | {
      leaseGeneration: string;
      recordId: string;
      status: "started";
    }
  | {
      responseBody: Record<string, unknown>;
      responseStatus: number;
      status: "replayed";
    };

export type AiJobSubmissionGovernanceDecision = {
  budgetLimitCents: number;
  budgetPeriod: {
    end: string;
    start: string;
  };
  credentialId: string;
  estimatedCostCents: number;
  modelConfigId: string;
};

export type AiJobSubmissionResult = {
  job: WorkerAiJob;
  submitted: boolean;
};

/**
 * Governance evaluation remains shared with the synchronous
 * `/api/generate-resource` job path. The idempotency primitives now live in
 * `idempotency.ts` and remain injected here until the dedicated Wave 9 direct
 * import cleanup, so this model never re-implements or forks them.
 */
export type AiJobSubmissionWriteModelDependencies<Config> = {
  authorizeWorkerSessionForRoute(input: {
    audience: string;
    client: PostgresClientLike;
    config: Config;
    now: Date;
    permission: "resource.generate";
    request: Request;
    sessionProof: string;
    tenantExternalKey: string;
    tenantUuid: string;
  }): Promise<{ userUuid: string }>;
  claimIdempotencyKey(input: {
    actorUserUuid: string;
    client: PostgresClientLike;
    idempotencyKey: string;
    requestHash: string;
    tenantUuid: string;
  }): Promise<AiJobSubmissionIdempotencyClaim>;
  completeIdempotencyKey(input: {
    client: PostgresClientLike;
    leaseGeneration: string;
    recordId: string;
    responseBody: Record<string, unknown>;
    responseStatus: number;
    tenantUuid: string;
  }): Promise<void>;
  createAuthorizationError(status: 409, code: string): Error;
  evaluateAiJobGovernance(input: {
    client: PostgresClientLike;
    jobInput: WorkerSubmitAiJobInput;
    providerKey: WorkerAiProviderKey;
    tenantUuid: string;
  }): Promise<AiJobSubmissionGovernanceDecision>;
  hashAiJobPrompt(input: {
    input: WorkerSubmitAiJobInput;
    providerKey: WorkerAiProviderKey;
  }): Promise<string>;
  hashRequestForIdempotency(input: {
    body: unknown;
    operationKey: string;
    requestMethod: string;
    requestPath: string;
  }): Promise<string>;
  idempotencyKeyFromRequest(request: Request): string;
  jobBudgetReservationInsertSql: string;
  jobCredentialLastUsedUpdateSql: string;
  jobReadModelSql: string;
  jobSubmissionInsertSql: string;
  requiredSessionProof(request: Request): string;
  serviceName: string;
  tenantExternalKeyToUuid(
    scope: "enterprise_tenant",
    externalKey: string | undefined
  ): Promise<string>;
};

export type AiJobSubmissionWriteInput<Config> = {
  audience: string;
  config: Config;
  connectionString: string;
  createPostgresClient(connectionString: string): PostgresClientLike;
  jobInput: WorkerSubmitAiJobInput;
  now: Date;
  request: Request;
  tenantExternalKey: string;
};

export type AiJobSubmissionWriteOutput = {
  replayed: boolean;
  responseBody: Record<string, unknown>;
  responseStatus: number;
};

const aiJobSubmissionOperationKey = "enterprise.ai.jobs.submit";
const aiJobSubmissionRoutePath = "/api/enterprise/ai/jobs";

const aiJobSubmissionOutboxInsertSql = `
INSERT INTO enterprise_outbox_events (
  tenant_id, aggregate_type, aggregate_id, event_type, payload, status
)
VALUES ($1, 'ai_generation_job', $2, 'ai.generation.queued', $3::jsonb, 'pending')
RETURNING id::text AS id
`;

export function createAiJobSubmissionPostgresWriteModel<Config>(
  dependencies: AiJobSubmissionWriteModelDependencies<Config>
): {
  submitAiGenerationJobToPostgres(
    input: AiJobSubmissionWriteInput<Config>
  ): Promise<AiJobSubmissionWriteOutput>;
} {
  async function submitAiGenerationJobToPostgres(
    input: AiJobSubmissionWriteInput<Config>
  ): Promise<AiJobSubmissionWriteOutput> {
    const sessionProof = dependencies.requiredSessionProof(input.request);
    const idempotencyKey = dependencies.idempotencyKeyFromRequest(input.request);
    const tenantUuid = await dependencies.tenantExternalKeyToUuid(
      "enterprise_tenant",
      input.tenantExternalKey
    );
    const requestHash = await dependencies.hashRequestForIdempotency({
      body: input.jobInput,
      operationKey: aiJobSubmissionOperationKey,
      requestMethod: "POST",
      requestPath: aiJobSubmissionRoutePath
    });

    return withWorkerPostgresTransaction({
      serviceName: dependencies.serviceName,
      clientEndError: "ai_job_submission_write_client_end_failed",
      connectionString: input.connectionString,
      createPostgresClient: input.createPostgresClient,
      rollbackError: "ai_job_submission_write_rollback_failed",
      run: async (client) => {
        await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenantUuid]);
        const authority = await dependencies.authorizeWorkerSessionForRoute({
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

        const idempotencyClaim = await dependencies.claimIdempotencyKey({
          actorUserUuid: authority.userUuid,
          client,
          idempotencyKey,
          requestHash,
          tenantUuid
        });

        if (idempotencyClaim.status === "replayed") {
          return {
            replayed: true,
            responseBody: idempotencyClaim.responseBody,
            responseStatus: idempotencyClaim.responseStatus
          };
        }

        const providerKey = input.jobInput.providerKey ??
          workerDefaultProviderForModality(input.jobInput.modality);
        const governance = await dependencies.evaluateAiJobGovernance({
          client,
          jobInput: input.jobInput,
          providerKey,
          tenantUuid
        });
        const promptHash = await dependencies.hashAiJobPrompt({
          input: input.jobInput,
          providerKey
        });
        const metadata = {
          ...(input.jobInput.metadata ?? {}),
          aiBudget: {
            estimatedCostCents: governance.estimatedCostCents,
            limitCents: governance.budgetLimitCents,
            periodEnd: governance.budgetPeriod.end,
            periodStart: governance.budgetPeriod.start
          },
          aiModelConfigId: governance.modelConfigId,
          aiProviderAuthRecordId: governance.credentialId,
          modality: input.jobInput.modality,
          providerMode: "queue",
          queuedBy: "cloudflare-worker",
          ...(input.jobInput.priority ? { priority: input.jobInput.priority } : {}),
          ...(input.jobInput.startTimeoutSeconds
            ? { startTimeoutSeconds: input.jobInput.startTimeoutSeconds }
            : {}),
          ...(input.jobInput.webhookUrl ? { webhookUrl: input.jobInput.webhookUrl } : {})
        };

        assertNoOutboxSecretFields(input.jobInput.input, aiJobPayloadError);
        assertNoOutboxSecretFields(metadata, aiJobPayloadError);

        const insertResult = await client.query(dependencies.jobSubmissionInsertSql, [
          tenantUuid,
          authority.userUuid,
          providerKey,
          input.jobInput.modelId,
          promptHash,
          input.jobInput.input,
          metadata
        ]);
        const jobId = nonEmptyString(insertResult.rows[0]?.id);

        if (!jobId) {
          throw new Error("ai_job_submission_insert_failed");
        }

        await client.query(dependencies.jobBudgetReservationInsertSql, [
          tenantUuid,
          jobId,
          providerKey,
          input.jobInput.modelId,
          input.jobInput.modality,
          governance.estimatedCostCents,
          governance.budgetPeriod.start,
          governance.budgetPeriod.end,
          {
            budgetLimitCents: governance.budgetLimitCents,
            credentialId: governance.credentialId,
            modelConfigId: governance.modelConfigId
          }
        ]);

        const credentialUpdate = await client.query(dependencies.jobCredentialLastUsedUpdateSql, [
          tenantUuid,
          governance.credentialId
        ]);

        if (!credentialUpdate.rows[0]) {
          throw dependencies.createAuthorizationError(409, "ai_provider_credential_missing");
        }

        const outboxPayload = {
          jobId,
          modality: input.jobInput.modality,
          modelId: input.jobInput.modelId,
          providerKey,
          queuedAt: new Date().toISOString(),
          tenantId: input.tenantExternalKey
        };

        assertNoOutboxSecretFields(outboxPayload);
        const outboxInsert = await client.query(aiJobSubmissionOutboxInsertSql, [
          tenantUuid,
          jobId,
          outboxPayload
        ]);

        if (!outboxInsert.rows[0]) {
          throw new Error("ai_job_submission_outbox_insert_failed");
        }

        const jobResult = await client.query(dependencies.jobReadModelSql, [
          tenantUuid,
          jobId
        ]);
        const jobRow = jobResult.rows[0];

        if (!jobRow) {
          throw new Error("ai_job_submission_readback_failed");
        }

        const responseBody = {
          result: {
            job: aiJobFromRow(jobRow as WorkerAiJobRow, input.tenantExternalKey),
            submitted: false
          } satisfies AiJobSubmissionResult,
          success: true
        };

        await dependencies.completeIdempotencyKey({
          client,
          leaseGeneration: idempotencyClaim.leaseGeneration,
          recordId: idempotencyClaim.recordId,
          responseBody,
          responseStatus: 202,
          tenantUuid
        });

        return {
          replayed: false,
          responseBody,
          responseStatus: 202
        };
      }
    });
  }

  return { submitAiGenerationJobToPostgres };
}
