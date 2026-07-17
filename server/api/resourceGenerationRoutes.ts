import { createDemoResource } from "../../src/features/resource-generation/demoGenerator";
import { parseGeneratedResource } from "../../src/features/resource-generation/parseGeneratedResource";
import type {
  GeneratedResource,
  ResourceGovernanceMetadata,
  ResourceInput
} from "../../src/features/resource-generation/types";
import { callModel, repairJsonWithModel } from "../ai/callModel";
import {
  runSynchronousEnterpriseAiGenerationJob,
  type RunSynchronousEnterpriseAiGenerationJobOptions
} from "../ai/aiJobPipeline";
import type { EnterpriseAiProviderRuntimeCredential } from "../ai/aiJobRepository";
import { tryParseJson } from "../ai/repairJson";
import {
  type EnterpriseRouteRegistrar,
  type EnterpriseRouteRequest,
  type EnterpriseRouteResponder,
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
import type { EnterpriseActor } from "../enterprise/enterpriseActor";
import {
  enforceAiGenerationPolicyPreflight,
  getEnterpriseSnapshot,
  recordAiSafetyEvaluation
} from "../enterprise/enterpriseRepository";
import {
  isEnterpriseProductionRuntime,
  shouldUsePostgresEnterpriseState
} from "../enterprise/enterpriseRuntimeBackend";
import { EnterpriseRepositoryError } from "../enterprise/enterpriseErrors";
import { buildResourcePrompt } from "../prompts/resourcePrompt";
import { resourceInputSchema } from "../schemas/generatedResourceSchema";

export interface ResourceGenerationRouteOptions {
  useDemoGeneration: boolean;
}

type TextAiProviderKey = Extract<ResourceGovernanceMetadata["modelProvider"], "google" | "openai">;

const generateResourceOperationKey = "resource.generate.sync";
const generateResourceRoutePath = "/api/generate-resource";

function configuredTextProvider(): TextAiProviderKey {
  return process.env.AI_DEFAULT_TEXT_PROVIDER?.trim() === "openai" ? "openai" : "google";
}

function configuredTextModelId(providerKey: TextAiProviderKey): string {
  return providerKey === "google"
    ? process.env.GEMINI_TEXT_MODEL?.trim() || "gemini-3.5-flash"
    : process.env.OPENAI_MODEL?.trim() || "gpt-5.4";
}

function assertProductionGovernedAiRuntime(): void {
  if (!isEnterpriseProductionRuntime()) {
    return;
  }

  let usesPostgresAuthority = false;

  try {
    usesPostgresAuthority = shouldUsePostgresEnterpriseState();
  } catch {
    usesPostgresAuthority = false;
  }

  if (!usesPostgresAuthority) {
    throw new EnterpriseRepositoryError(
      503,
      "PostgreSQL-governed AI generation is required in enterprise production."
    );
  }
}

async function generateResourceForInput(
  input: ResourceInput,
  options: ResourceGenerationRouteOptions,
  runtimeCredential?: EnterpriseAiProviderRuntimeCredential
): Promise<GeneratedResource> {
  if (options.useDemoGeneration) {
    return createDemoResource(input);
  }

  const prompt = buildResourcePrompt(input);
  const raw = await callModel(prompt, {
    credentials: runtimeCredential?.credentials,
    providerKey: configuredTextProvider()
  });

  let modelPayload: unknown;

  try {
    modelPayload = tryParseJson(raw);
  } catch {
    const repaired = await repairJsonWithModel(raw, {
      credentials: runtimeCredential?.credentials,
      providerKey: configuredTextProvider()
    });
    modelPayload = tryParseJson(repaired);
  }

  return parseGeneratedResource(modelPayload, input, {
    modelProvider: configuredTextProvider()
  });
}

async function generateResourceWithEnterpriseLedger(
  input: ResourceInput,
  options: ResourceGenerationRouteOptions,
  actor: EnterpriseActor,
  aiJobOptions: RunSynchronousEnterpriseAiGenerationJobOptions = {}
): Promise<GeneratedResource> {
  if (!shouldUsePostgresEnterpriseState()) {
    return generateResourceForInput(input, options);
  }

  const textProvider = configuredTextProvider();
  const modelId = options.useDemoGeneration
    ? "demo-resource-generator"
    : configuredTextModelId(textProvider);
  const result = await runSynchronousEnterpriseAiGenerationJob(
    {
      providerKey: options.useDemoGeneration ? "openai" : textProvider,
      modelId,
      modality: "text",
      input: {
        resourceInput: input
      },
      metadata: {
        demoGeneration: options.useDemoGeneration,
        workflow: "resource.generate"
      }
    },
    actor,
    async (runtimeCredential) => {
      const resource = await generateResourceForInput(input, options, runtimeCredential);

      return {
        raw: {
          resourceId: resource.id,
          resourceType: resource.resourceType,
          title: resource.title
        },
        value: resource
      };
    },
    aiJobOptions
  );

  return result.value;
}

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
        message: "Enterprise resource generation idempotency failure marker failed",
        error: failureError instanceof Error
          ? { message: failureError.message, stack: failureError.stack }
          : { message: String(failureError) }
      })
    );
  }
}

async function runIdempotentResourceGeneration(input: {
  actor: EnterpriseActor;
  options: ResourceGenerationRouteOptions;
  request: EnterpriseRouteRequest;
  requestBody: ResourceInput;
  response: EnterpriseRouteResponder;
  snapshot: Awaited<ReturnType<typeof getEnterpriseSnapshot>>;
}): Promise<void> {
  const idempotencyKey = idempotencyKeyFromRequest(input.request);
  const requestHash = enterpriseIdempotencyRequestHash({
    body: input.requestBody,
    operationKey: generateResourceOperationKey,
    requestMethod: "POST",
    requestPath: generateResourceRoutePath
  });

  if (!shouldUsePostgresEnterpriseState()) {
    await enforceAiGenerationPolicyPreflight(input.requestBody, input.actor, input.snapshot);
    const resource = await generateResourceWithEnterpriseLedger(
      input.requestBody,
      input.options,
      input.actor
    );
    await recordAiSafetyEvaluation(resource, input.actor, input.snapshot);

    input.response.status(200).json({
      success: true,
      resource
    });
    return;
  }

  let idempotencyRecordId: string | undefined;
  let idempotencyLeaseGeneration: string | undefined;
  let idempotencyTenantExternalKey: string | undefined;
  const actor = input.actor;
  const snapshot = input.snapshot;

  try {
    idempotencyTenantExternalKey = actor.tenantId;
    const idempotencyClaim = await claimEnterpriseIdempotencyKey({
      actorExternalKey: actor.id,
      idempotencyKey,
      operationKey: generateResourceOperationKey,
      requestHash,
      requestMethod: "POST",
      requestPath: generateResourceRoutePath,
      tenantExternalKey: actor.tenantId
    });

    if (idempotencyClaim.status === "replayed") {
      input.response.setHeader("x-digentra-idempotency-replayed", "true");
      input.response.status(idempotencyClaim.responseStatus).json(idempotencyClaim.responseBody);
      return;
    }

    idempotencyRecordId = idempotencyClaim.recordId;
    idempotencyLeaseGeneration = idempotencyClaim.leaseGeneration;
    await enforceAiGenerationPolicyPreflight(input.requestBody, actor, snapshot);
    const resource = await generateResourceWithEnterpriseLedger(
      input.requestBody,
      input.options,
      actor
    );
    await recordAiSafetyEvaluation(resource, actor, snapshot);
    const responseBody = {
      success: true,
      resource
    };

    await completeEnterpriseIdempotencyKey({
      leaseGeneration: idempotencyLeaseGeneration,
      recordId: idempotencyRecordId,
      responseBody,
      responseStatus: 200,
      tenantExternalKey: actor.tenantId
    });
    input.response.status(200).json(responseBody);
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

export function registerResourceGenerationRoutes(
  app: EnterpriseRouteRegistrar,
  options: ResourceGenerationRouteOptions
): void {
  app.post("/api/generate-resource", async (request: EnterpriseRouteRequest, response: EnterpriseRouteResponder) => {
    const parsedInput = resourceInputSchema.safeParse(request.body);

    if (!parsedInput.success) {
      sendValidationError(response, parsedInput.error);
      return;
    }

    const input = parsedInput.data as ResourceInput;

    try {
      assertProductionGovernedAiRuntime();
      const snapshot = await getEnterpriseSnapshot();
      const actor = getEnterpriseActorWithPermission(
        snapshot,
        request as unknown as Parameters<typeof getEnterpriseActorWithPermission>[1],
        "resource.generate"
      );
      await runIdempotentResourceGeneration({
        actor,
        options,
        request,
        requestBody: input,
        response,
        snapshot
      });
    } catch (error) {
      sendRouteError(response, error);
    }
  });
}
