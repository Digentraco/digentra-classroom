import { z } from "zod";
import {
  type EnterpriseRouteRegistrar,
  type EnterpriseRouteRequest,
  type EnterpriseRouteResponder,
  requiredHeader,
  requiredSignedWebhookSignatureHeader,
  requiredSignedWebhookTimestampHeader,
  routeBodyObject,
  routeParam,
  sendRouteError,
  sendValidationError
} from "./enterpriseRouteUtils";
import {
  claimEnterpriseIdempotencyKey,
  completeEnterpriseIdempotencyKey,
  enterpriseIdempotencyRequestHash,
  failEnterpriseIdempotencyKey,
  idempotencyKeyFromRequest
} from "../enterprise/enterpriseApiIdempotency";
import { getEnterpriseActorWithPermission } from "../enterprise/authorization";
import { EnterpriseRepositoryError } from "../enterprise/enterpriseErrors";
import { getEnterpriseSnapshot } from "../enterprise/enterpriseRepository";
import { submitEnterpriseAiGenerationJob } from "../ai/aiJobPipeline";
import { dispatchEnterpriseAiOutboxBatch } from "../ai/aiOutboxDispatcher";
import {
  assertConfiguredAiOutboxWebhookDelivery,
  dispatchAiOutboxEventToWebhook,
  hasConfiguredAiOutboxWebhookDestination
} from "../ai/aiOutboxHttpDelivery";
import { buildEnterpriseAiEvaluationRegressionReport } from "../ai/aiEvaluationRegression";
import { buildEnterpriseAiOperationsEvidenceExport } from "../ai/aiOperationsEvidenceExport";
import {
  deleteAiMediaAsset,
  getAiProviderObservabilityReport,
  getAiBudgetSummary,
  getAiMediaAsset,
  getAiGenerationJob,
  listAiProviderCredentials,
  listAiMediaAssets,
  listAiOutboxEvents,
  listAiGenerationJobs,
  listAiModelConfigs,
  processFalAiWebhook,
  quarantineAiMediaAsset,
  retryAiOutboxEvent,
  rollbackEnterpriseAiModelConfigPolicy,
  sanitizeAiProviderCredentialForResponse,
  upsertEnterpriseAiProviderCredential,
  upsertEnterpriseAiModelConfig
} from "../ai/aiJobRepository";
import { listEnterpriseAiOperationsEvidenceFromPostgres } from "../enterprise/enterprisePostgresOperationalRecords";
import { createSignedMediaAssetAccess } from "../ai/mediaAssetStorage";
import { verifyAiWebhookSignature } from "../ai/aiWebhookSecurity";
import type {
  RollbackEnterpriseAiModelPolicyInput,
  SubmitEnterpriseAiJobInput,
  UpsertEnterpriseAiModelConfigInput,
  UpsertEnterpriseAiProviderCredentialInput
} from "../../src/features/enterprise/enterpriseAiJobs";

const aiModalities = ["text", "image", "video", "audio", "model3d", "multimodal", "embedding"] as const;
const aiProviderKeys = ["openai", "fal", "google"] as const;
const outboxStatuses = ["pending", "processing", "sent", "failed"] as const;
const submitAiJobOperationKey = "enterprise.ai.jobs.submit";
const submitAiJobRoutePath = "/api/enterprise/ai/jobs";
const quarantineAiMediaAssetOperationKey = "enterprise.ai.media-assets.quarantine";
const quarantineAiMediaAssetRoutePath = "/api/enterprise/ai/media-assets/:id/quarantine";
const deleteAiMediaAssetOperationKey = "enterprise.ai.media-assets.delete";
const deleteAiMediaAssetRoutePath = "/api/enterprise/ai/media-assets/:id";
const dispatchAiOutboxEventsOperationKey = "enterprise.ai.outbox-events.dispatch";
const dispatchAiOutboxEventsRoutePath = "/api/enterprise/ai/outbox-events/dispatch";
const retryAiOutboxEventOperationKey = "enterprise.ai.outbox-events.retry";
const retryAiOutboxEventRoutePath = "/api/enterprise/ai/outbox-events/:id/retry";

const strictAiRouteObject = <Shape extends z.ZodRawShape>(shape: Shape) => z.object(shape).strict();
const emptyAiRouteBodySchema = strictAiRouteObject({});
const strictAiIntegerQueryParam = (input: { max: number; min: number }) =>
  z
    .string()
    .trim()
    .regex(/^[0-9]+$/, "Enterprise numeric query parameter must be a decimal integer.")
    .transform((value) => Number.parseInt(value, 10))
    .pipe(z.number().int().min(input.min).max(input.max))
    .optional();
const aiCostPolicyStorageKeys = [
  "costCentsPerRun",
  "estimatedCostCents",
  "monthlyBudgetCents",
  "tenantMonthlyBudgetCents"
] as const;
const aiCostPolicyDecimalStoragePattern = /^[0-9]+([.][0-9]{1,4})?$/;
const aiCostPolicyMaxCents = 99_999_999.9999;
const aiJobPayloadMaxDepth = 6;
const aiJobPayloadMaxEntries = 200;
const aiProviderCredentialMetadataTicketPattern =
  /^(?:AI|CHG|INC|JIRA|OPS|SEC|TICKET)-[A-Z0-9][A-Z0-9_-]{1,80}$/i;
const aiJobPayloadSensitiveFieldPattern =
  /(^|[_-])(api[_-]?key|authorization|bearer|access[_-]?token|refresh[_-]?token|id[_-]?token|client[_-]?secret|private[_-]?key|secret|password|credential|signature|webhook[_-]?secret)([_-]|$)/i;
const aiJobPayloadBinaryFieldPattern =
  /(^|[_-])(b64[_-]?json|b64|base64|base64[_-]?content|image[_-]?base64|audio[_-]?base64|video[_-]?base64|model3d[_-]?base64|binary|bytes|byte[_-]?array|raw[_-]?data)([_-]|$)/i;
const aiJobPayloadInlineDataUrlPattern = /^data:[^;,\s]+;base64,/i;

interface AiJobPayloadValidationState {
  entries: number;
  entryLimitReported: boolean;
  seen: WeakSet<object>;
}

const aiCostPolicySchema = z
  .record(z.string().trim().min(1).max(120), z.unknown())
  .superRefine((policy, context) => {
    for (const key of aiCostPolicyStorageKeys) {
      if (!Object.prototype.hasOwnProperty.call(policy, key)) {
        continue;
      }

      const value = policy[key];
      const serializedValue =
        typeof value === "number" && Number.isFinite(value)
          ? String(value)
          : typeof value === "string"
            ? value
            : undefined;

      if (
        !serializedValue ||
        !aiCostPolicyDecimalStoragePattern.test(serializedValue) ||
        Number(serializedValue) > aiCostPolicyMaxCents
      ) {
        context.addIssue({
          code: z.ZodIssueCode.custom,
          message: `${key} must be a nonnegative decimal that fits NUMERIC(12,4) cents storage.`,
          path: [key]
        });
      }
    }
  });

function normalizeAiJobPayloadFieldName(key: string): string {
  return key.replace(/([a-z0-9])([A-Z])/g, "$1_$2").toLowerCase();
}

function addAiJobPayloadIssue(
  context: z.RefinementCtx,
  path: (string | number)[],
  message: string
): void {
  context.addIssue({
    code: z.ZodIssueCode.custom,
    message,
    path
  });
}

function validateAiJobPayloadValue(
  value: unknown,
  context: z.RefinementCtx,
  path: (string | number)[],
  state: AiJobPayloadValidationState,
  payloadLabel = "AI job payload"
): void {
  if (path.length > aiJobPayloadMaxDepth) {
    addAiJobPayloadIssue(context, path, `${payloadLabel} cannot exceed depth ${aiJobPayloadMaxDepth}.`);
    return;
  }

  if (typeof value === "string") {
    if (aiJobPayloadInlineDataUrlPattern.test(value.trim())) {
      addAiJobPayloadIssue(
        context,
        path,
        `${payloadLabel} must reference uploaded media instead of inline base64 data URLs.`
      );
    }

    return;
  }

  if (value === null || typeof value !== "object") {
    return;
  }

  if (state.seen.has(value)) {
    addAiJobPayloadIssue(context, path, `${payloadLabel} cannot contain circular references.`);
    return;
  }

  state.seen.add(value);

  if (Array.isArray(value)) {
    for (const [index, item] of value.entries()) {
      state.entries += 1;

      if (state.entries > aiJobPayloadMaxEntries) {
        if (!state.entryLimitReported) {
          state.entryLimitReported = true;
          addAiJobPayloadIssue(
            context,
            [...path, index],
            `${payloadLabel} cannot exceed ${aiJobPayloadMaxEntries} entries.`
          );
        }

        return;
      }

      validateAiJobPayloadValue(item, context, [...path, index], state, payloadLabel);
    }

    return;
  }

  for (const [key, nestedValue] of Object.entries(value)) {
    state.entries += 1;

    if (state.entries > aiJobPayloadMaxEntries) {
      if (!state.entryLimitReported) {
        state.entryLimitReported = true;
        addAiJobPayloadIssue(
          context,
          [...path, key],
          `${payloadLabel} cannot exceed ${aiJobPayloadMaxEntries} entries.`
        );
      }

      return;
    }

    const normalizedKey = normalizeAiJobPayloadFieldName(key);

    if (aiJobPayloadSensitiveFieldPattern.test(normalizedKey)) {
      addAiJobPayloadIssue(
        context,
        [...path, key],
        `${payloadLabel} cannot include credential, token, password, signature, or secret fields.`
      );
      continue;
    }

    if (aiJobPayloadBinaryFieldPattern.test(normalizedKey)) {
      addAiJobPayloadIssue(
        context,
        [...path, key],
        `${payloadLabel} must reference managed media assets instead of inline base64 or binary fields.`
      );
      continue;
    }

    validateAiJobPayloadValue(nestedValue, context, [...path, key], state, payloadLabel);
  }
}

const aiJobPayloadSchema = z
  .record(z.string().trim().min(1).max(120), z.unknown())
  .superRefine((payload, context) => {
    validateAiJobPayloadValue(payload, context, [], {
      entries: 0,
      entryLimitReported: false,
      seen: new WeakSet<object>()
    });
  });

const aiModelPolicyPayloadSchema = z
  .record(z.string().trim().min(1).max(120), z.unknown())
  .superRefine((payload, context) => {
    validateAiJobPayloadValue(payload, context, [], {
      entries: 0,
      entryLimitReported: false,
      seen: new WeakSet<object>()
    }, "AI model policy payload");
  });

const aiJobInputSchema = strictAiRouteObject({
  providerKey: z.enum(aiProviderKeys).optional(),
  modelId: z.string().trim().min(1).max(240),
  modality: z.enum(aiModalities),
  input: aiJobPayloadSchema,
  metadata: aiJobPayloadSchema.optional(),
  priority: z.enum(["low", "normal"]).optional(),
  startTimeoutSeconds: z.number().int().min(1).max(600).optional(),
  webhookUrl: z.string().trim().url().optional()
});

const aiModelConfigSchema = strictAiRouteObject({
  providerKey: z.enum(aiProviderKeys),
  modelId: z.string().trim().min(1).max(240),
  displayName: z.string().trim().min(1).max(240),
  modality: z.enum(aiModalities),
  status: z.enum(["sandbox", "approved", "disabled"]).optional(),
  capabilities: aiModelPolicyPayloadSchema.optional(),
  safetyPolicy: aiModelPolicyPayloadSchema.optional(),
  costPolicy: aiCostPolicySchema.optional()
});

const aiModelPolicyRollbackSchema = strictAiRouteObject({
  status: z.enum(["sandbox", "approved", "disabled"]).optional(),
  capabilities: aiModelPolicyPayloadSchema.optional(),
  safetyPolicy: aiModelPolicyPayloadSchema.optional(),
  costPolicy: aiCostPolicySchema.optional(),
  rollbackReason: z.string().trim().min(1).max(500),
  rollbackTicket: z.string().trim().min(1).max(160).optional()
});

const aiProviderCredentialMetadataSchema = strictAiRouteObject({
  ticket: z
    .string()
    .trim()
    .min(1)
    .max(96)
    .regex(
      aiProviderCredentialMetadataTicketPattern,
      "Provider credential metadata ticket must be a bounded change or security ticket id."
    )
    .optional()
});

const aiProviderCredentialSchema = strictAiRouteObject({
  providerKey: z.enum(aiProviderKeys),
  externalKey: z.string().trim().min(1).max(160).optional(),
  displayName: z.string().trim().min(1).max(240),
  status: z.enum(["active", "disabled", "rotating"]).optional(),
  credentialType: z.enum(["env", "encrypted_secret", "external_vault"]).optional(),
  secretRef: z.string().trim().min(1).max(240),
  secretHash: z.string().trim().min(1).max(240).optional(),
  allowedModalities: z.array(z.enum(aiModalities)).optional(),
  metadata: aiProviderCredentialMetadataSchema.optional(),
  rotateFromCredentialId: z.string().trim().uuid().optional(),
  rotationReason: z.string().trim().min(1).max(500).optional(),
  rotationDueAt: z.string().trim().min(1).max(80).optional()
});

const aiWebhookPayloadSchema = z.record(z.string().trim().min(1).max(120), z.unknown());

const aiOutboxDispatchSchema = strictAiRouteObject({
  limit: z.number().int().min(1).max(100).optional(),
  maxAttempts: z.number().int().min(1).max(20).optional(),
  retryBaseDelaySeconds: z.number().int().min(1).max(86_400).optional(),
  retryMaxDelaySeconds: z.number().int().min(1).max(86_400).optional(),
  staleProcessingSeconds: z.number().int().min(1).max(86_400).optional()
});

const aiMediaAssetAccessQuerySchema = strictAiRouteObject({
  expiresInSeconds: strictAiIntegerQueryParam({ min: 60, max: 3600 })
});

const aiMediaAssetLifecycleSchema = strictAiRouteObject({
  reason: z.string().trim().min(1).max(500).optional()
});

const aiProviderObservabilityQuerySchema = strictAiRouteObject({
  windowHours: strictAiIntegerQueryParam({ min: 1, max: 720 })
});

const aiOperationsEvidenceQuerySchema = strictAiRouteObject({
  category: z.enum([
    "ai_evaluation_regression",
    "ai_provider_failover",
    "ai_provider_observability"
  ]).optional(),
  exportProfile: z.enum(["incident_review", "procurement"]).optional(),
  limit: strictAiIntegerQueryParam({ min: 1, max: 100 }),
  releaseGate: z.string().trim().min(1).max(160).optional(),
  status: z.enum(["failed", "passed"]).optional()
});

const aiBoundedListQuerySchema = strictAiRouteObject({
  limit: strictAiIntegerQueryParam({ min: 1, max: 100 })
});

const aiModelConfigsQuerySchema = strictAiRouteObject({
  modality: z.enum(aiModalities).optional(),
  providerKey: z.enum(aiProviderKeys).optional()
});

const aiOutboxEventsQuerySchema = strictAiRouteObject({
  limit: strictAiIntegerQueryParam({ min: 1, max: 100 }),
  status: z.enum(outboxStatuses).optional()
});

async function markIdempotencyFailure(input: {
  error: unknown;
  leaseGeneration: string | undefined;
  recordId: string | undefined;
  tenantExternalKey: string | undefined;
}): Promise<void> {
  if (!input.leaseGeneration || !input.recordId || !input.tenantExternalKey) {
    return;
  }

  try {
    await failEnterpriseIdempotencyKey({
      error: input.error,
      leaseGeneration: input.leaseGeneration,
      recordId: input.recordId,
      tenantExternalKey: input.tenantExternalKey
    });
  } catch (failureError) {
    if (process.env.NODE_ENV === "test" || process.env.VITEST) {
      return;
    }

    console.error(
      JSON.stringify({
        timestamp: new Date().toISOString(),
        level: "error",
        message: "Enterprise idempotency failure marker failed",
        error: failureError instanceof Error
          ? { message: failureError.message, stack: failureError.stack }
          : { message: String(failureError) }
      })
    );
  }
}

type EnterpriseAiRouteActor = ReturnType<typeof getEnterpriseActorWithPermission>;
type EnterpriseAiAuthIngress = Parameters<typeof getEnterpriseActorWithPermission>[1];

async function runIdempotentAiMutation(input: {
  actor: EnterpriseAiRouteActor;
  buildResponseBody: () => Promise<Record<string, unknown>>;
  operationKey: string;
  request: EnterpriseRouteRequest;
  requestBody: unknown;
  requestMethod: "DELETE" | "POST";
  requestPath: string;
  response: EnterpriseRouteResponder;
  responseStatus: number;
}): Promise<void> {
  let idempotencyRecordId: string | undefined;
  let idempotencyLeaseGeneration: string | undefined;
  let idempotencyTenantExternalKey: string | undefined;

  try {
    idempotencyTenantExternalKey = input.actor.tenantId;
    const idempotencyKey = idempotencyKeyFromRequest(input.request);
    const requestHash = enterpriseIdempotencyRequestHash({
      body: input.requestBody,
      operationKey: input.operationKey,
      requestMethod: input.requestMethod,
      requestPath: input.requestPath
    });
    const idempotencyClaim = await claimEnterpriseIdempotencyKey({
      actorExternalKey: input.actor.id,
      idempotencyKey,
      operationKey: input.operationKey,
      requestHash,
      requestMethod: input.requestMethod,
      requestPath: input.requestPath,
      tenantExternalKey: input.actor.tenantId
    });

    if (idempotencyClaim.status === "replayed") {
      input.response.setHeader("x-digentra-idempotency-replayed", "true");
      input.response.status(idempotencyClaim.responseStatus).json(idempotencyClaim.responseBody);
      return;
    }

    idempotencyRecordId = idempotencyClaim.recordId;
    idempotencyLeaseGeneration = idempotencyClaim.leaseGeneration;
    const responseBody = await input.buildResponseBody();

    await completeEnterpriseIdempotencyKey({
      leaseGeneration: idempotencyLeaseGeneration,
      recordId: idempotencyRecordId,
      responseBody,
      responseStatus: input.responseStatus,
      tenantExternalKey: input.actor.tenantId
    });
    input.response.status(input.responseStatus).json(responseBody);
  } catch (error) {
    await markIdempotencyFailure({
      error,
      leaseGeneration: idempotencyLeaseGeneration,
      recordId: idempotencyRecordId,
      tenantExternalKey: idempotencyTenantExternalKey
    });
    throw error;
  }
}

export function registerEnterpriseAiRoutes(app: EnterpriseRouteRegistrar) {
  app.get("/api/enterprise/ai/provider-credentials", async (request: EnterpriseRouteRequest, response: EnterpriseRouteResponder) => {
    try {
      const snapshot = await getEnterpriseSnapshot();
      const actor = getEnterpriseActorWithPermission(snapshot, request as unknown as EnterpriseAiAuthIngress, "security.manage");

      response.json({
        success: true,
        providerCredentials: (
          await listAiProviderCredentials({
            tenantExternalKey: actor.tenantId
          })
        ).map(sanitizeAiProviderCredentialForResponse)
      });
    } catch (error) {
      sendRouteError(response, error);
    }
  });

  app.put("/api/enterprise/ai/provider-credentials", async (request: EnterpriseRouteRequest, response: EnterpriseRouteResponder) => {
    const parsed = aiProviderCredentialSchema.safeParse(request.body ?? {});

    if (!parsed.success) {
      sendValidationError(response, parsed.error);
      return;
    }

    try {
      const snapshot = await getEnterpriseSnapshot();
      const actor = getEnterpriseActorWithPermission(snapshot, request as unknown as EnterpriseAiAuthIngress, "security.manage");

      response.json({
        success: true,
        providerCredential: sanitizeAiProviderCredentialForResponse(
          await upsertEnterpriseAiProviderCredential({
            ...(parsed.data as UpsertEnterpriseAiProviderCredentialInput),
            tenantExternalKey: actor.tenantId
          })
        )
      });
    } catch (error) {
      sendRouteError(response, error);
    }
  });

  app.get("/api/enterprise/ai/budget", async (request: EnterpriseRouteRequest, response: EnterpriseRouteResponder) => {
    try {
      const snapshot = await getEnterpriseSnapshot();
      const actor = getEnterpriseActorWithPermission(snapshot, request as unknown as EnterpriseAiAuthIngress, "security.manage");

      response.json({
        success: true,
        budget: await getAiBudgetSummary({
          tenantExternalKey: actor.tenantId
        })
      });
    } catch (error) {
      sendRouteError(response, error);
    }
  });

  app.get("/api/enterprise/ai/provider-observability", async (request: EnterpriseRouteRequest, response: EnterpriseRouteResponder) => {
    const parsed = aiProviderObservabilityQuerySchema.safeParse(request.query ?? {});

    if (!parsed.success) {
      sendValidationError(response, parsed.error);
      return;
    }

    try {
      const snapshot = await getEnterpriseSnapshot();
      const actor = getEnterpriseActorWithPermission(snapshot, request as unknown as EnterpriseAiAuthIngress, "security.manage");

      response.json({
        success: true,
        observability: await getAiProviderObservabilityReport({
          tenantExternalKey: actor.tenantId,
          windowHours: parsed.data.windowHours
        })
      });
    } catch (error) {
      sendRouteError(response, error);
    }
  });

  app.get("/api/enterprise/ai/evaluation-regressions", async (request: EnterpriseRouteRequest, response: EnterpriseRouteResponder) => {
    try {
      const snapshot = await getEnterpriseSnapshot();
      const actor = getEnterpriseActorWithPermission(snapshot, request as unknown as EnterpriseAiAuthIngress, "security.manage");

      response.json({
        success: true,
        report: buildEnterpriseAiEvaluationRegressionReport({
          evaluations: snapshot.aiSafetyEvaluations,
          tenantId: actor.tenantId
        })
      });
    } catch (error) {
      sendRouteError(response, error);
    }
  });

  app.get("/api/enterprise/ai/operations-evidence", async (request: EnterpriseRouteRequest, response: EnterpriseRouteResponder) => {
    const parsed = aiOperationsEvidenceQuerySchema.safeParse(request.query ?? {});

    if (!parsed.success) {
      sendValidationError(response, parsed.error);
      return;
    }

    try {
      const snapshot = await getEnterpriseSnapshot();
      const actor = getEnterpriseActorWithPermission(snapshot, request as unknown as EnterpriseAiAuthIngress, "security.manage");
      const evidence = await listEnterpriseAiOperationsEvidenceFromPostgres({
        category: parsed.data.category,
        limit: parsed.data.limit,
        releaseGate: parsed.data.releaseGate,
        status: parsed.data.status,
        tenantExternalKey: actor.tenantId
      });
      const exportBundle = parsed.data.exportProfile
        ? buildEnterpriseAiOperationsEvidenceExport({
            evidence,
            filters: parsed.data,
            profile: parsed.data.exportProfile
          })
        : undefined;

      response.json({
        success: true,
        result: {
          evidence,
          ...(exportBundle ? { exportBundle } : {})
        }
      });
    } catch (error) {
      sendRouteError(response, error);
    }
  });

  app.get("/api/enterprise/ai/policy-decisions", async (request: EnterpriseRouteRequest, response: EnterpriseRouteResponder) => {
    const parsed = aiBoundedListQuerySchema.safeParse(request.query ?? {});

    if (!parsed.success) {
      sendValidationError(response, parsed.error);
      return;
    }

    try {
      const snapshot = await getEnterpriseSnapshot();
      getEnterpriseActorWithPermission(snapshot, request as unknown as EnterpriseAiAuthIngress, "security.manage");
      const limit = parsed.data.limit ?? 50;

      response.json({
        success: true,
        policyDecisions: snapshot.policyDecisions
          .filter((decision) => decision.action === "resource.generate")
          .slice(0, limit)
      });
    } catch (error) {
      sendRouteError(response, error);
    }
  });

  app.get("/api/enterprise/ai/model-configs", async (request: EnterpriseRouteRequest, response: EnterpriseRouteResponder) => {
    const parsed = aiModelConfigsQuerySchema.safeParse(request.query ?? {});

    if (!parsed.success) {
      sendValidationError(response, parsed.error);
      return;
    }

    try {
      const snapshot = await getEnterpriseSnapshot();
      const actor = getEnterpriseActorWithPermission(snapshot, request as unknown as EnterpriseAiAuthIngress, "enterprise.read");

      response.json({
        success: true,
        modelConfigs: await listAiModelConfigs({
          modality: parsed.data.modality,
          providerKey: parsed.data.providerKey,
          tenantExternalKey: actor.tenantId
        })
      });
    } catch (error) {
      sendRouteError(response, error);
    }
  });

  app.put("/api/enterprise/ai/model-configs", async (request: EnterpriseRouteRequest, response: EnterpriseRouteResponder) => {
    const parsed = aiModelConfigSchema.safeParse(request.body ?? {});

    if (!parsed.success) {
      sendValidationError(response, parsed.error);
      return;
    }

    try {
      const snapshot = await getEnterpriseSnapshot();
      const actor = getEnterpriseActorWithPermission(snapshot, request as unknown as EnterpriseAiAuthIngress, "security.manage");

      response.json({
        success: true,
        modelConfig: await upsertEnterpriseAiModelConfig({
          ...(parsed.data as UpsertEnterpriseAiModelConfigInput),
          tenantExternalKey: actor.tenantId
        })
      });
    } catch (error) {
      sendRouteError(response, error);
    }
  });

  app.post("/api/enterprise/ai/model-configs/:id/rollback", async (request: EnterpriseRouteRequest, response: EnterpriseRouteResponder) => {
    const parsed = aiModelPolicyRollbackSchema.safeParse(request.body ?? {});

    if (!parsed.success) {
      sendValidationError(response, parsed.error);
      return;
    }

    try {
      const snapshot = await getEnterpriseSnapshot();
      const actor = getEnterpriseActorWithPermission(snapshot, request as unknown as EnterpriseAiAuthIngress, "security.manage");

      response.json({
        success: true,
        result: await rollbackEnterpriseAiModelConfigPolicy({
          ...(parsed.data as RollbackEnterpriseAiModelPolicyInput),
          actorExternalKey: actor.id,
          modelConfigId: routeParam(request.params.id),
          tenantExternalKey: actor.tenantId
        })
      });
    } catch (error) {
      sendRouteError(response, error);
    }
  });

  app.get("/api/enterprise/ai/jobs", async (request: EnterpriseRouteRequest, response: EnterpriseRouteResponder) => {
    const parsed = aiBoundedListQuerySchema.safeParse(request.query ?? {});

    if (!parsed.success) {
      sendValidationError(response, parsed.error);
      return;
    }

    try {
      const snapshot = await getEnterpriseSnapshot();
      const actor = getEnterpriseActorWithPermission(snapshot, request as unknown as EnterpriseAiAuthIngress, "resource.generate");

      response.json({
        success: true,
        jobs: await listAiGenerationJobs({
          limit: parsed.data.limit,
          tenantExternalKey: actor.tenantId
        })
      });
    } catch (error) {
      sendRouteError(response, error);
    }
  });

  app.get("/api/enterprise/ai/jobs/:id", async (request: EnterpriseRouteRequest, response: EnterpriseRouteResponder) => {
    try {
      const snapshot = await getEnterpriseSnapshot();
      const actor = getEnterpriseActorWithPermission(snapshot, request as unknown as EnterpriseAiAuthIngress, "resource.generate");

      response.json({
        success: true,
        job: await getAiGenerationJob(actor.tenantId, routeParam(request.params.id))
      });
    } catch (error) {
      sendRouteError(response, error);
    }
  });

  app.get("/api/enterprise/ai/media-assets", async (request: EnterpriseRouteRequest, response: EnterpriseRouteResponder) => {
    const parsed = aiBoundedListQuerySchema.safeParse(request.query ?? {});

    if (!parsed.success) {
      sendValidationError(response, parsed.error);
      return;
    }

    try {
      const snapshot = await getEnterpriseSnapshot();
      const actor = getEnterpriseActorWithPermission(snapshot, request as unknown as EnterpriseAiAuthIngress, "resource.generate");

      response.json({
        success: true,
        mediaAssets: await listAiMediaAssets({
          limit: parsed.data.limit,
          tenantExternalKey: actor.tenantId
        })
      });
    } catch (error) {
      sendRouteError(response, error);
    }
  });

  app.get("/api/enterprise/ai/media-assets/:id/access", async (request: EnterpriseRouteRequest, response: EnterpriseRouteResponder) => {
    const parsed = aiMediaAssetAccessQuerySchema.safeParse(request.query ?? {});

    if (!parsed.success) {
      sendValidationError(response, parsed.error);
      return;
    }

    try {
      const snapshot = await getEnterpriseSnapshot();
      const actor = getEnterpriseActorWithPermission(snapshot, request as unknown as EnterpriseAiAuthIngress, "resource.generate");
      const mediaAsset = await getAiMediaAsset({
        mediaAssetId: routeParam(request.params.id),
        tenantExternalKey: actor.tenantId
      });

      if (mediaAsset.status !== "available") {
        throw new EnterpriseRepositoryError(
          409,
          "Enterprise media asset must be available before signed access can be issued."
        );
      }

      response.json({
        success: true,
        access: createSignedMediaAssetAccess({
          asset: mediaAsset,
          expiresInSeconds: parsed.data.expiresInSeconds
        })
      });
    } catch (error) {
      sendRouteError(response, error);
    }
  });

  app.post("/api/enterprise/ai/media-assets/:id/quarantine", async (request: EnterpriseRouteRequest, response: EnterpriseRouteResponder) => {
    const parsed = aiMediaAssetLifecycleSchema.safeParse(request.body ?? {});

    if (!parsed.success) {
      sendValidationError(response, parsed.error);
      return;
    }

    try {
      const snapshot = await getEnterpriseSnapshot();
      const actor = getEnterpriseActorWithPermission(snapshot, request as unknown as EnterpriseAiAuthIngress, "security.manage");
      const mediaAssetId = routeParam(request.params.id);

      await runIdempotentAiMutation({
        actor,
        buildResponseBody: async () => ({
          success: true,
          mediaAsset: await quarantineAiMediaAsset({
            actorExternalKey: actor.id,
            mediaAssetId,
            reason: parsed.data.reason,
            tenantExternalKey: actor.tenantId
          })
        }),
        operationKey: quarantineAiMediaAssetOperationKey,
        request,
        requestBody: {
          ...parsed.data,
          mediaAssetId
        },
        requestMethod: "POST",
        requestPath: quarantineAiMediaAssetRoutePath,
        response,
        responseStatus: 200
      });
    } catch (error) {
      sendRouteError(response, error);
    }
  });

  app.delete("/api/enterprise/ai/media-assets/:id", async (request: EnterpriseRouteRequest, response: EnterpriseRouteResponder) => {
    const parsed = aiMediaAssetLifecycleSchema.safeParse(request.body ?? {});

    if (!parsed.success) {
      sendValidationError(response, parsed.error);
      return;
    }

    try {
      const snapshot = await getEnterpriseSnapshot();
      const actor = getEnterpriseActorWithPermission(snapshot, request as unknown as EnterpriseAiAuthIngress, "security.manage");
      const mediaAssetId = routeParam(request.params.id);

      await runIdempotentAiMutation({
        actor,
        buildResponseBody: async () => ({
          success: true,
          mediaAsset: await deleteAiMediaAsset({
            actorExternalKey: actor.id,
            mediaAssetId,
            reason: parsed.data.reason,
            tenantExternalKey: actor.tenantId
          })
        }),
        operationKey: deleteAiMediaAssetOperationKey,
        request,
        requestBody: {
          ...parsed.data,
          mediaAssetId
        },
        requestMethod: "DELETE",
        requestPath: deleteAiMediaAssetRoutePath,
        response,
        responseStatus: 200
      });
    } catch (error) {
      sendRouteError(response, error);
    }
  });

  app.get("/api/enterprise/ai/outbox-events", async (request: EnterpriseRouteRequest, response: EnterpriseRouteResponder) => {
    const parsed = aiOutboxEventsQuerySchema.safeParse(request.query ?? {});

    if (!parsed.success) {
      sendValidationError(response, parsed.error);
      return;
    }

    try {
      const snapshot = await getEnterpriseSnapshot();
      const actor = getEnterpriseActorWithPermission(snapshot, request as unknown as EnterpriseAiAuthIngress, "security.manage");

      response.json({
        success: true,
        outboxEvents: await listAiOutboxEvents({
          limit: parsed.data.limit,
          status: parsed.data.status,
          tenantExternalKey: actor.tenantId
        })
      });
    } catch (error) {
      sendRouteError(response, error);
    }
  });

  app.post("/api/enterprise/ai/outbox-events/dispatch", async (request: EnterpriseRouteRequest, response: EnterpriseRouteResponder) => {
    const parsed = aiOutboxDispatchSchema.safeParse(request.body ?? {});

    if (!parsed.success) {
      sendValidationError(response, parsed.error);
      return;
    }

    try {
      const snapshot = await getEnterpriseSnapshot();
      const actor = getEnterpriseActorWithPermission(snapshot, request as unknown as EnterpriseAiAuthIngress, "security.manage");

      if (!hasConfiguredAiOutboxWebhookDestination()) {
        throw new EnterpriseRepositoryError(
          409,
          "Enterprise AI outbox webhook destination is not configured."
        );
      }
      assertConfiguredAiOutboxWebhookDelivery();

      await runIdempotentAiMutation({
        actor,
        buildResponseBody: async () => ({
          success: true,
          result: await dispatchEnterpriseAiOutboxBatch({
            ...parsed.data,
            dispatchEvent: dispatchAiOutboxEventToWebhook,
            tenantExternalKey: actor.tenantId
          })
        }),
        operationKey: dispatchAiOutboxEventsOperationKey,
        request,
        requestBody: parsed.data,
        requestMethod: "POST",
        requestPath: dispatchAiOutboxEventsRoutePath,
        response,
        responseStatus: 202
      });
    } catch (error) {
      sendRouteError(response, error);
    }
  });

  app.post("/api/enterprise/ai/outbox-events/:id/retry", async (request: EnterpriseRouteRequest, response: EnterpriseRouteResponder) => {
    const parsedBody = emptyAiRouteBodySchema.safeParse(routeBodyObject(request.body));

    if (!parsedBody.success) {
      sendValidationError(response, parsedBody.error);
      return;
    }

    try {
      const snapshot = await getEnterpriseSnapshot();
      const actor = getEnterpriseActorWithPermission(snapshot, request as unknown as EnterpriseAiAuthIngress, "security.manage");
      const outboxEventId = routeParam(request.params.id);

      await runIdempotentAiMutation({
        actor,
        buildResponseBody: async () => ({
          success: true,
          outboxEvent: await retryAiOutboxEvent({
            outboxEventId,
            tenantExternalKey: actor.tenantId
          })
        }),
        operationKey: retryAiOutboxEventOperationKey,
        request,
        requestBody: {
          outboxEventId
        },
        requestMethod: "POST",
        requestPath: retryAiOutboxEventRoutePath,
        response,
        responseStatus: 200
      });
    } catch (error) {
      sendRouteError(response, error);
    }
  });

  app.post("/api/enterprise/ai/jobs", async (request: EnterpriseRouteRequest, response: EnterpriseRouteResponder) => {
    const parsed = aiJobInputSchema.safeParse(request.body ?? {});

    if (!parsed.success) {
      sendValidationError(response, parsed.error);
      return;
    }

    let idempotencyRecordId: string | undefined;
    let idempotencyLeaseGeneration: string | undefined;
    let idempotencyTenantExternalKey: string | undefined;

    try {
      const snapshot = await getEnterpriseSnapshot();
      const actor = getEnterpriseActorWithPermission(snapshot, request as unknown as EnterpriseAiAuthIngress, "resource.generate");
      idempotencyTenantExternalKey = actor.tenantId;
      const idempotencyKey = idempotencyKeyFromRequest(request);
      const requestHash = enterpriseIdempotencyRequestHash({
        body: parsed.data,
        operationKey: submitAiJobOperationKey,
        requestMethod: "POST",
        requestPath: submitAiJobRoutePath
      });
      const idempotencyClaim = await claimEnterpriseIdempotencyKey({
        actorExternalKey: actor.id,
        idempotencyKey,
        operationKey: submitAiJobOperationKey,
        requestHash,
        requestMethod: "POST",
        requestPath: submitAiJobRoutePath,
        tenantExternalKey: actor.tenantId
      });

      if (idempotencyClaim.status === "replayed") {
        response.setHeader("x-digentra-idempotency-replayed", "true");
        response.status(idempotencyClaim.responseStatus).json(idempotencyClaim.responseBody);
        return;
      }

      idempotencyRecordId = idempotencyClaim.recordId;
      idempotencyLeaseGeneration = idempotencyClaim.leaseGeneration;
      const result = await submitEnterpriseAiGenerationJob(
        parsed.data as SubmitEnterpriseAiJobInput,
        actor
      );
      const responseBody = {
        success: true,
        result
      };

      await completeEnterpriseIdempotencyKey({
        leaseGeneration: idempotencyLeaseGeneration,
        recordId: idempotencyRecordId,
        responseBody,
        responseStatus: 202,
        tenantExternalKey: actor.tenantId
      });
      response.status(202).json(responseBody);
    } catch (error) {
      await markIdempotencyFailure({
        error,
        leaseGeneration: idempotencyLeaseGeneration,
        recordId: idempotencyRecordId,
        tenantExternalKey: idempotencyTenantExternalKey
      });
      sendRouteError(response, error);
    }
  });

  app.post("/api/enterprise/ai/webhooks/fal", async (request: EnterpriseRouteRequest, response: EnterpriseRouteResponder) => {
    const parsed = aiWebhookPayloadSchema.safeParse(request.body ?? {});

    if (!parsed.success) {
      sendValidationError(response, parsed.error);
      return;
    }

    try {
      const tenantExternalKey = requiredHeader(
        request,
        "x-digentra-tenant-id",
        "Tenant header is required for enterprise AI webhooks."
      );
      const timestamp = requiredSignedWebhookTimestampHeader(
        request,
        "x-digentra-ai-timestamp",
        "AI webhook timestamp header is required."
      );
      const signature = requiredSignedWebhookSignatureHeader(
        request,
        "x-digentra-ai-signature",
        "AI webhook signature header is required."
      );
      verifyAiWebhookSignature({
        payload: parsed.data,
        secret: process.env.FAL_WEBHOOK_SECRET,
        signature,
        timestamp
      });

      response.status(202).json({
        success: true,
        result: await processFalAiWebhook({
          headers: {
            "x-digentra-ai-signature": signature ? "present" : "missing",
            "x-digentra-ai-timestamp": timestamp
          },
          payload: parsed.data,
          tenantExternalKey
        })
      });
    } catch (error) {
      sendRouteError(response, error);
    }
  });
}
