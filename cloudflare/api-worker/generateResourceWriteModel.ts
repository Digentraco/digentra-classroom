import type { PostgresClientLike } from "./postgresTransaction";
import { withWorkerConnectedPostgresTransaction } from "./postgresTransaction";
import { isRecord, nonEmptyString } from "./requestPrimitives";
import { assertNoOutboxSecretFields } from "./aiOutboxEventPrimitives";
import { assertAiBudgetCommitRecorded } from "./aiBudgetPrimitives";
import { aiJobPayloadError, type WorkerSubmitAiJobInput } from "./aiJobPrimitives";
import type { WorkerAiProviderKey } from "./aiModelConfigPrimitives";
import type {
  AiJobSubmissionGovernanceDecision,
  AiJobSubmissionIdempotencyClaim
} from "./aiJobSubmissionWriteModel";
import {
  workerAiSafetyOutputForResource,
  workerGenerateResourceGovernance,
  workerGenerateResourcePolicyDecision,
  workerGeneratedResourceContent,
  workerGeneratedResourceFromModel,
  type GeneratedResource,
  type GenerateResourceErrorFactory,
  type PolicyDecision,
  type ResourceInput,
  type WorkerSessionAuthority
} from "./generateResourcePrimitives";
import { buildResourcePrompt } from "../../src/features/resource-generation/buildResourcePrompt";

const generateResourceRoutePath = "/api/generate-resource";
const generateResourceOperationKey = "resource.generate.sync";

const aiJobSyncCompletionUpdateSql = `
UPDATE enterprise_ai_generation_jobs
SET status = 'succeeded',
  output = $3::jsonb,
  error_message = NULL,
  cost_cents = COALESCE($4, cost_cents),
  latency_ms = COALESCE($5, latency_ms),
  external_request_id = COALESCE($6, external_request_id),
  external_gateway_request_id = COALESCE($7, external_gateway_request_id),
  metadata = metadata || $8::jsonb,
  updated_at = $9::timestamptz,
  completed_at = $9::timestamptz
WHERE id::text = $1
  AND tenant_id = $2
RETURNING id::text AS id
`;
const aiJobSyncFailureUpdateSql = `
UPDATE enterprise_ai_generation_jobs
SET status = 'failed',
  error_message = $3,
  metadata = metadata || $4::jsonb,
  updated_at = $5::timestamptz,
  completed_at = $5::timestamptz
WHERE id::text = $1
  AND tenant_id = $2
RETURNING id::text AS id
`;
const aiJobBudgetCommitSql = `
UPDATE enterprise_ai_budget_ledger
SET status = 'committed',
  amount_cents = COALESCE($2, amount_cents),
  metadata = metadata || $3::jsonb,
  updated_at = now()
WHERE generation_job_id::text = $1
  AND tenant_id = $4
  AND ($2 IS NULL OR $2 <= amount_cents)
RETURNING id::text AS id
`;
const aiJobBudgetReleaseSql = `
UPDATE enterprise_ai_budget_ledger
SET status = 'released',
  amount_cents = 0,
  metadata = metadata || $2::jsonb,
  updated_at = now()
WHERE generation_job_id::text = $1
  AND tenant_id = $3
  AND status <> 'committed'
RETURNING id::text AS id
`;
const generatedResourceRuntimeInsertSql = `
INSERT INTO enterprise_resources (
  id, tenant_id, external_key, created_by_user_id, title,
  resource_type, subject, grade_level, status, input, content, governance,
  created_at, updated_at, deleted_at
)
VALUES (
  $1,
  $2,
  $3,
  $4::uuid,
  $5,
  $6,
  $7,
  $8,
  'ready',
  $9::jsonb,
  $10::jsonb,
  $11::jsonb,
  $12::timestamptz,
  $12::timestamptz,
  NULL
)
ON CONFLICT (id) DO UPDATE SET
  external_key = EXCLUDED.external_key,
  title = EXCLUDED.title,
  resource_type = EXCLUDED.resource_type,
  subject = EXCLUDED.subject,
  grade_level = EXCLUDED.grade_level,
  status = EXCLUDED.status,
  input = EXCLUDED.input,
  content = EXCLUDED.content,
  governance = EXCLUDED.governance,
  updated_at = EXCLUDED.updated_at,
  deleted_at = NULL
RETURNING id::text AS id
`;

type WorkerGenerateResourceInitialization =
  | {
      authority: WorkerSessionAuthority;
      credentialId: string;
      finalized?: false;
      governance: AiJobSubmissionGovernanceDecision;
      idempotencyRecordId: string;
      idempotencyLeaseGeneration: string;
      jobId: string;
      modelId: string;
      providerKey: Extract<WorkerAiProviderKey, "google" | "openai">;
      promptHash: string;
      replayed: false;
      tenantUuid: string;
    }
  | {
      finalized: true;
      replayed: false;
      responseBody: Record<string, unknown>;
      responseStatus: number;
    }
  | {
      finalized?: false;
      replayed: true;
      responseBody: Record<string, unknown>;
      responseStatus: number;
    };

export type WorkerGenerateResourceTextResult = {
  costCents?: number;
  externalGatewayRequestId?: string;
  externalRequestId?: string;
  latencyMs?: number;
  metadata?: Record<string, unknown>;
  raw: unknown;
};

/**
 * `jobSubmissionInsertSql`, `jobBudgetReservationInsertSql`,
 * `jobCredentialLastUsedUpdateSql`, the idempotency claim/complete
 * primitives, AI job governance evaluation, and prompt hashing are shared
 * with the AI job submission write model (Slice S3). Idempotency now lives in
 * `idempotency.ts` and remains injected into both consumers until the
 * dedicated Wave 9 direct-import cleanup. `appendAuditLogEntry`,
 * `insertPolicyDecision`, and
 * `safeErrorType` are shared with dozens of other still-inline monolith
 * flows and are injected the same way the district launch unit action
 * write model already injects `appendAuditLogEntry`.
 */
export type GenerateResourceWriteModelDependencies<Config> = {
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
    permission: "resource.generate";
    request: Request;
    sessionProof: string;
    tenantExternalKey: string;
    tenantUuid: string;
  }): Promise<WorkerSessionAuthority>;
  claimIdempotencyKey(input: {
    actorUserUuid: string;
    client: PostgresClientLike;
    idempotencyKey: string;
    operationKey: string;
    requestHash: string;
    requestPath: string;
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
  createAuthorizationError(status: 400 | 409 | 503, code: string): Error;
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
  insertPolicyDecision(input: {
    authority: WorkerSessionAuthority;
    client: PostgresClientLike;
    decision: PolicyDecision;
    tenantUuid: string;
  }): Promise<void>;
  jobBudgetReservationInsertSql: string;
  jobCredentialLastUsedUpdateSql: string;
  jobSubmissionInsertSql: string;
  requiredSessionProof(request: Request): string;
  safeErrorType(error: unknown): string;
  serviceName: string;
  tenantExternalKeyToUuid(
    scope: string,
    externalKey: string | undefined
  ): Promise<string>;
};

export type GenerateResourceInPostgresInput<Config> = {
  audience: string;
  config: Config;
  connectionString: string;
  createPostgresClient(connectionString: string): PostgresClientLike;
  generateResourceText?(input: {
    credentialId: string;
    modelId: string;
    prompt: string;
    providerKey: Extract<WorkerAiProviderKey, "google" | "openai">;
    requestId: string;
    tenantExternalKey: string;
  }): Promise<WorkerGenerateResourceTextResult>;
  modelId: string;
  now: Date;
  providerKey: Extract<WorkerAiProviderKey, "google" | "openai">;
  request: Request;
  requestBody: ResourceInput;
  requestId: string;
  tenantExternalKey: string;
};

function isGenerateResourceAuthorizationError(
  error: unknown
): error is { code: string; status: number } {
  return (
    typeof error === "object" &&
    error !== null &&
    typeof (error as { code?: unknown }).code === "string" &&
    typeof (error as { status?: unknown }).status === "number"
  );
}

export function createGenerateResourceWriteModel<Config>(
  dependencies: GenerateResourceWriteModelDependencies<Config>
): {
  completeGenerateResourceInPostgres(input: {
    authority: WorkerSessionAuthority;
    client: PostgresClientLike;
    idempotencyRecordId: string;
    jobId: string;
    modelResult: WorkerGenerateResourceTextResult;
    now: Date;
    request: Request;
    requestId: string;
    resource: GeneratedResource;
    tenantExternalKey: string;
    tenantUuid: string;
  }): Promise<Record<string, unknown>>;
  generateResourceInPostgres(
    input: GenerateResourceInPostgresInput<Config>
  ): Promise<{ replayed: boolean; responseBody: Record<string, unknown>; responseStatus: number }>;
  initializeGenerateResourceInPostgres(input: {
    audience: string;
    client: PostgresClientLike;
    config: Config;
    modelId: string;
    now: Date;
    providerKey: Extract<WorkerAiProviderKey, "google" | "openai">;
    request: Request;
    requestBody: ResourceInput;
    requestId: string;
    tenantExternalKey: string;
  }): Promise<WorkerGenerateResourceInitialization>;
  markGenerateResourceJobFailed(input: {
    client: PostgresClientLike;
    error: unknown;
    idempotencyRecordId: string;
    jobId: string;
    tenantUuid: string;
  }): Promise<void>;
} {
  const errorFactory: GenerateResourceErrorFactory = (status, code) =>
    dependencies.createAuthorizationError(status, code);

  async function initializeGenerateResourceInPostgres(input: {
    audience: string;
    client: PostgresClientLike;
    config: Config;
    modelId: string;
    now: Date;
    providerKey: Extract<WorkerAiProviderKey, "google" | "openai">;
    request: Request;
    requestBody: ResourceInput;
    requestId: string;
    tenantExternalKey: string;
  }): Promise<WorkerGenerateResourceInitialization> {
    const sessionProof = dependencies.requiredSessionProof(input.request);
    const idempotencyKey = dependencies.idempotencyKeyFromRequest(input.request);
    const tenantUuid = await dependencies.tenantExternalKeyToUuid(
      "enterprise_tenant",
      input.tenantExternalKey
    );
    const jobInput: WorkerSubmitAiJobInput = {
      input: {
        resourceInput: input.requestBody
      },
      metadata: {
        workflow: "resource.generate"
      },
      modality: "text",
      modelId: input.modelId,
      providerKey: input.providerKey
    };
    const requestHash = await dependencies.hashRequestForIdempotency({
      body: {
        modelId: input.modelId,
        providerKey: input.providerKey,
        resourceInput: input.requestBody
      },
      operationKey: generateResourceOperationKey,
      requestMethod: "POST",
      requestPath: generateResourceRoutePath
    });

    return withWorkerConnectedPostgresTransaction({
      serviceName: dependencies.serviceName,
      client: input.client,
      rollbackError: "generate_resource_initialization_rollback_failed",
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
          operationKey: generateResourceOperationKey,
          requestHash,
          requestPath: generateResourceRoutePath,
          tenantUuid
        });

        if (idempotencyClaim.status === "replayed") {
          return {
            finalized: false,
            replayed: true,
            responseBody: idempotencyClaim.responseBody,
            responseStatus: idempotencyClaim.responseStatus
          };
        }

        const nowIso = input.now.toISOString();
        const preflightGovernance = await workerGenerateResourceGovernance({
          checkedAt: nowIso,
          modelProvider: input.providerKey,
          resourceInput: input.requestBody
        });
        const policyDecision = workerGenerateResourcePolicyDecision({
          authority,
          governance: preflightGovernance,
          nowIso,
          requestId: input.requestId,
          tenantExternalKey: input.tenantExternalKey
        });

        await dependencies.insertPolicyDecision({
          authority,
          client,
          decision: policyDecision,
          tenantUuid
        });
        await dependencies.appendAuditLogEntry({
          action: "policy.decision.recorded",
          authority,
          client,
          createdAt: new Date(nowIso),
          entityId: policyDecision.id,
          entityType: "policy",
          metadata: {
            effect: policyDecision.effect,
            inputFingerprint: policyDecision.entityId ?? null,
            resourceType: input.requestBody.resourceType,
            workflow: "ai.generation.preflight"
          },
          request: input.request,
          requestId: input.requestId,
          tenantExternalKey: input.tenantExternalKey,
          tenantUuid
        });

        if (policyDecision.effect === "block") {
          const responseBody = {
            error: "ai_generation_policy_preflight_blocked",
            success: false
          };

          await dependencies.completeIdempotencyKey({
            client,
            leaseGeneration: idempotencyClaim.leaseGeneration,
            recordId: idempotencyClaim.recordId,
            responseBody,
            responseStatus: 409,
            tenantUuid
          });

          return {
            finalized: true,
            replayed: false,
            responseBody,
            responseStatus: 409
          };
        }

        const governance = await dependencies.evaluateAiJobGovernance({
          client,
          jobInput,
          providerKey: input.providerKey,
          tenantUuid
        });
        const promptHash = await dependencies.hashAiJobPrompt({
          input: jobInput,
          providerKey: input.providerKey
        });
        const metadata = {
          aiBudget: {
            estimatedCostCents: governance.estimatedCostCents,
            limitCents: governance.budgetLimitCents,
            periodEnd: governance.budgetPeriod.end,
            periodStart: governance.budgetPeriod.start
          },
          aiModelConfigId: governance.modelConfigId,
          aiPolicyDecisionId: policyDecision.id,
          aiProviderAuthRecordId: governance.credentialId,
          modality: "text",
          providerMode: "sync-worker",
          queuedBy: "cloudflare-worker",
          workflow: "resource.generate"
        };

        assertNoOutboxSecretFields(jobInput.input, aiJobPayloadError);
        assertNoOutboxSecretFields(metadata, aiJobPayloadError);
        const insertResult = await client.query(dependencies.jobSubmissionInsertSql, [
          tenantUuid,
          authority.userUuid,
          input.providerKey,
          input.modelId,
          promptHash,
          jobInput.input,
          metadata
        ]);
        const jobId = nonEmptyString(insertResult.rows[0]?.id);

        if (!jobId) {
          throw new Error("generate_resource_ai_job_insert_failed");
        }

        await client.query(dependencies.jobBudgetReservationInsertSql, [
          tenantUuid,
          jobId,
          input.providerKey,
          input.modelId,
          "text",
          governance.estimatedCostCents,
          governance.budgetPeriod.start,
          governance.budgetPeriod.end,
          {
            budgetLimitCents: governance.budgetLimitCents,
            credentialId: governance.credentialId,
            modelConfigId: governance.modelConfigId,
            workflow: "resource.generate"
          }
        ]);

        const credentialUpdate = await client.query(dependencies.jobCredentialLastUsedUpdateSql, [
          tenantUuid,
          governance.credentialId
        ]);

        if (!credentialUpdate.rows[0]) {
          throw dependencies.createAuthorizationError(409, "ai_provider_credential_missing");
        }

        return {
          authority,
          credentialId: governance.credentialId,
          finalized: false,
          governance,
          idempotencyRecordId: idempotencyClaim.recordId,
          idempotencyLeaseGeneration: idempotencyClaim.leaseGeneration,
          jobId,
          modelId: input.modelId,
          providerKey: input.providerKey,
          promptHash,
          replayed: false,
          tenantUuid
        };
      }
    });
  }

  async function markGenerateResourceJobFailed(input: {
    client: PostgresClientLike;
    error: unknown;
    idempotencyRecordId: string;
    idempotencyLeaseGeneration: string;
    jobId: string;
    tenantUuid: string;
  }): Promise<void> {
    const code = isGenerateResourceAuthorizationError(input.error)
      ? input.error.code
      : "generate_resource_model_failed";
    const responseStatus = isGenerateResourceAuthorizationError(input.error) ? input.error.status : 503;
    const nowIso = new Date().toISOString();
    const responseBody = {
      error: code,
      success: false
    };

    await withWorkerConnectedPostgresTransaction({
      serviceName: dependencies.serviceName,
      client: input.client,
      rollbackError: "generate_resource_write_model_rollback_failed",
      run: async (client) => {
        await client.query("SELECT set_config('app.tenant_id', $1, true)", [input.tenantUuid]);
        await client.query(aiJobSyncFailureUpdateSql, [
          input.jobId,
          input.tenantUuid,
          code,
          {
            failedAt: nowIso,
            failureType: dependencies.safeErrorType(input.error),
            providerMode: "sync-worker"
          },
          nowIso
        ]);
        await client.query(aiJobBudgetReleaseSql, [
          input.jobId,
          {
            reason: code,
            releasedAt: nowIso
          },
          input.tenantUuid
        ]);
        await dependencies.completeIdempotencyKey({
          client,
          leaseGeneration: input.idempotencyLeaseGeneration,
          recordId: input.idempotencyRecordId,
          responseBody,
          responseStatus,
          tenantUuid: input.tenantUuid
        });
      }
    });
  }

  async function completeGenerateResourceInPostgres(input: {
    authority: WorkerSessionAuthority;
    client: PostgresClientLike;
    idempotencyRecordId: string;
    idempotencyLeaseGeneration: string;
    jobId: string;
    modelResult: WorkerGenerateResourceTextResult;
    now: Date;
    request: Request;
    requestId: string;
    resource: GeneratedResource;
    tenantExternalKey: string;
    tenantUuid: string;
  }): Promise<Record<string, unknown>> {
    const nowIso = input.now.toISOString();
    const aiSafetyOutput = workerAiSafetyOutputForResource(input.resource);
    const governance = isRecord(input.resource.governance) ? input.resource.governance : {};
    const evaluationId = nonEmptyString(governance.evaluationId) ?? input.resource.id;
    const responseBody = {
      resource: input.resource,
      success: true
    };

    if (input.modelResult.metadata) {
      assertNoOutboxSecretFields(
        input.modelResult.metadata,
        () => dependencies.createAuthorizationError(503, "generate_resource_provider_metadata_invalid")
      );
    }

    await withWorkerConnectedPostgresTransaction({
      serviceName: dependencies.serviceName,
      client: input.client,
      rollbackError: "generate_resource_write_model_rollback_failed",
      run: async (client) => {
        await client.query("SELECT set_config('app.tenant_id', $1, true)", [input.tenantUuid]);
        await client.query(aiJobSyncCompletionUpdateSql, [
          input.jobId,
          input.tenantUuid,
          aiSafetyOutput,
          input.modelResult.costCents ?? null,
          input.modelResult.latencyMs ?? null,
          input.modelResult.externalRequestId ?? null,
          input.modelResult.externalGatewayRequestId ?? null,
          {
            aiSafetyEvaluationId: evaluationId,
            generatedResourceId: input.resource.id,
            providerMode: "sync-worker",
            resultReceivedAt: nowIso,
            ...(input.modelResult.metadata ? { providerMetadata: input.modelResult.metadata } : {})
          },
          nowIso
        ]);
        const budgetCommit = await client.query(aiJobBudgetCommitSql, [
          input.jobId,
          input.modelResult.costCents ?? null,
          {
            committedAt: nowIso,
            resourceId: input.resource.id
          },
          input.tenantUuid
        ]);

        assertAiBudgetCommitRecorded(
          budgetCommit,
          (status, code) => dependencies.createAuthorizationError(status, code)
        );
        await client.query(generatedResourceRuntimeInsertSql, [
          await dependencies.tenantExternalKeyToUuid("enterprise_resource", input.resource.id),
          input.tenantUuid,
          input.resource.id,
          input.authority.userUuid,
          input.resource.title,
          input.resource.resourceType,
          input.resource.subject,
          input.resource.gradeLevel,
          input.resource.input,
          workerGeneratedResourceContent(input.resource),
          input.resource.governance ?? {},
          input.resource.createdAt
        ]);
        await dependencies.appendAuditLogEntry({
          action: "resource.generated",
          authority: input.authority,
          client,
          createdAt: input.now,
          entityId: input.resource.id,
          entityType: "resource",
          metadata: {
            aiJobId: input.jobId,
            evaluationId,
            modelProvider: nonEmptyString(governance.modelProvider) ?? null,
            resourceType: input.resource.resourceType,
            riskLevel: nonEmptyString(governance.riskLevel) ?? null,
            status: nonEmptyString(governance.status) ?? null
          },
          request: input.request,
          requestId: input.requestId,
          tenantExternalKey: input.tenantExternalKey,
          tenantUuid: input.tenantUuid
        });
        await dependencies.completeIdempotencyKey({
          client,
          leaseGeneration: input.idempotencyLeaseGeneration,
          recordId: input.idempotencyRecordId,
          responseBody,
          responseStatus: 200,
          tenantUuid: input.tenantUuid
        });
      }
    });

    return responseBody;
  }

  async function generateResourceInPostgres(
    input: GenerateResourceInPostgresInput<Config>
  ): Promise<{ replayed: boolean; responseBody: Record<string, unknown>; responseStatus: number }> {
    const client = input.createPostgresClient(input.connectionString);
    let initialized: WorkerGenerateResourceInitialization | undefined;

    try {
      await client.connect();
      initialized = await initializeGenerateResourceInPostgres({
        audience: input.audience,
        client,
        config: input.config,
        modelId: input.modelId,
        now: input.now,
        providerKey: input.providerKey,
        request: input.request,
        requestBody: input.requestBody,
        requestId: input.requestId,
        tenantExternalKey: input.tenantExternalKey
      });

      if (initialized.finalized || initialized.replayed) {
        return {
          replayed: initialized.replayed,
          responseBody: initialized.responseBody,
          responseStatus: initialized.responseStatus
        };
      }

      const prompt = buildResourcePrompt(input.requestBody);
      let modelResult: WorkerGenerateResourceTextResult;
      let resource: GeneratedResource;

      try {
        if (!input.generateResourceText) {
          throw dependencies.createAuthorizationError(503, "generate_resource_model_executor_not_configured");
        }

        modelResult = await input.generateResourceText({
          credentialId: initialized.credentialId,
          modelId: initialized.modelId,
          prompt,
          providerKey: initialized.providerKey,
          requestId: input.requestId,
          tenantExternalKey: input.tenantExternalKey
        });
        resource = await workerGeneratedResourceFromModel(
          {
            modelProvider: initialized.providerKey,
            nowIso: input.now.toISOString(),
            raw: modelResult.raw,
            resourceInput: input.requestBody
          },
          errorFactory
        );
      } catch (error) {
        await markGenerateResourceJobFailed({
          client,
          error,
          idempotencyRecordId: initialized.idempotencyRecordId,
          idempotencyLeaseGeneration: initialized.idempotencyLeaseGeneration,
          jobId: initialized.jobId,
          tenantUuid: initialized.tenantUuid
        });
        throw isGenerateResourceAuthorizationError(error)
          ? error
          : dependencies.createAuthorizationError(503, "generate_resource_model_failed");
      }

      let responseBody: Record<string, unknown>;

      try {
        responseBody = await completeGenerateResourceInPostgres({
          authority: initialized.authority,
          client,
          idempotencyRecordId: initialized.idempotencyRecordId,
          idempotencyLeaseGeneration: initialized.idempotencyLeaseGeneration,
          jobId: initialized.jobId,
          modelResult,
          now: input.now,
          request: input.request,
          requestId: input.requestId,
          resource,
          tenantExternalKey: input.tenantExternalKey,
          tenantUuid: initialized.tenantUuid
        });
      } catch (error) {
        await markGenerateResourceJobFailed({
          client,
          error,
          idempotencyRecordId: initialized.idempotencyRecordId,
          idempotencyLeaseGeneration: initialized.idempotencyLeaseGeneration,
          jobId: initialized.jobId,
          tenantUuid: initialized.tenantUuid
        });
        throw isGenerateResourceAuthorizationError(error)
          ? error
          : dependencies.createAuthorizationError(503, "generate_resource_model_failed");
      }

      return {
        replayed: false,
        responseBody,
        responseStatus: 200
      };
    } finally {
      await client.end().catch((endError: unknown) => {
        console.error(
          JSON.stringify({
            error: "generate_resource_write_model_client_end_failed",
            errorType: dependencies.safeErrorType(endError),
            service: dependencies.serviceName
          })
        );
      });
    }
  }

  return {
    completeGenerateResourceInPostgres,
    generateResourceInPostgres,
    initializeGenerateResourceInPostgres,
    markGenerateResourceJobFailed
  };
}
